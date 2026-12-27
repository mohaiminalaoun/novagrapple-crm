locals {
  # Only a starting point: releases copy these jobs and use their own image. After
  # changing a job in Terraform, release again so that it runs the newest image.
  api_image_tag = "d1ebc98"

  api_image = "${aws_ecr_repository.api.repository_url}:${local.api_image_tag}"

  # The password is left out because this address is saved in Terraform's state.
  # "verify-full" makes the API check that the server is really this database.
  database_url = "postgresql://${aws_db_instance.main.username}@${aws_db_instance.main.endpoint}/${aws_db_instance.main.db_name}?sslmode=verify-full&sslrootcert=/app/certs/us-east-1-bundle.pem"
}

resource "aws_ecs_cluster" "main" {
  name = "novagrapple"
}

resource "aws_cloudwatch_log_group" "api" {
  name              = "/novagrapple/api"
  retention_in_days = 30
}

# AWS uses this role to start a container. The code inside the container never gets it.
resource "aws_iam_role" "start_containers" {
  name = "novagrapple-start-containers"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRole"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy" "start_containers" {
  name = "start-containers"
  role = aws_iam_role.start_containers.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "SignInToImageStore"
        Effect = "Allow"
        Action = "ecr:GetAuthorizationToken"
        # AWS does not allow this action to be limited to one repository.
        Resource = "*"
      },
      {
        Sid      = "DownloadImage"
        Effect   = "Allow"
        Action   = ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"]
        Resource = aws_ecr_repository.api.arn
      },
      {
        Sid      = "ReadDatabasePassword"
        Effect   = "Allow"
        Action   = "ssm:GetParameters"
        Resource = aws_ssm_parameter.database_password.arn
      },
      {
        Sid      = "ReadTunnelToken"
        Effect   = "Allow"
        Action   = "ssm:GetParameters"
        Resource = local.tunnel_token_arn
      },
      {
        Sid      = "ReadNewAccount"
        Effect   = "Allow"
        Action   = "ssm:GetParameters"
        Resource = local.new_account_arn
      },
      {
        Sid      = "WriteLogs"
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.api.arn}:*"
      },
    ]
  })
}

# This only describes the job. Nothing runs until someone starts it.
resource "aws_ecs_task_definition" "migrate" {
  family                   = "novagrapple-migrate"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 256
  memory                   = 512
  execution_role_arn       = aws_iam_role.start_containers.arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "ARM64"
  }

  container_definitions = jsonencode([{
    name                   = "migrate"
    image                  = local.api_image
    command                = ["node", "dist/db/migrate.js"]
    essential              = true
    readonlyRootFilesystem = true
    environment            = [{ name = "DATABASE_URL", value = local.database_url }]
    secrets                = [{ name = "PGPASSWORD", valueFrom = aws_ssm_parameter.database_password.arn }]
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.api.name
        "awslogs-region"        = "us-east-1"
        "awslogs-stream-prefix" = "migrate"
      }
    }
  }])
}
