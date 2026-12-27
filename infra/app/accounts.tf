locals {
  # Exists only while an account is being created. The command that starts the job
  # stores the details here, with the password already hashed, and deletes them after.
  new_account_arn = "arn:aws:ssm:us-east-1:${data.aws_caller_identity.current.account_id}:parameter/novagrapple/new-account"
}

# This only describes the job. "npm run account:create:aws" starts it.
resource "aws_ecs_task_definition" "create_account" {
  family                   = "novagrapple-create-account"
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
    name                   = "create-account"
    image                  = local.api_image
    command                = ["node", "dist/scripts/save-account.js"]
    essential              = true
    readonlyRootFilesystem = true
    environment            = [{ name = "DATABASE_URL", value = local.database_url }]
    secrets = [
      { name = "PGPASSWORD", valueFrom = aws_ssm_parameter.database_password.arn },
      { name = "NEW_ACCOUNT", valueFrom = local.new_account_arn },
    ]
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.api.name
        "awslogs-region"        = "us-east-1"
        "awslogs-stream-prefix" = "create-account"
      }
    }
  }])
}
