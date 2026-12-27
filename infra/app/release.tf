# Lets GitHub Actions release the API without a stored AWS key. GitHub signs a short-lived
# token for each job, and AWS swaps it for credentials that expire.

locals {
  task_definition_arn_prefix = "arn:aws:ecs:us-east-1:${data.aws_caller_identity.current.account_id}:task-definition"
}

resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

resource "aws_iam_role" "release" {
  name = "novagrapple-release"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRoleWithWebIdentity"
      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          # The numbers are GitHub's permanent IDs, so nobody can get in by reusing the
          # names. The environment only accepts jobs from main that were approved.
          "token.actions.githubusercontent.com:sub" = "repo:mohaiminalaoun@11583167/novagrapple-crm@1506405812:environment:production"
        }
      }
    }]
  })
}

# A release can run any code with the database password, because that is what releasing
# means. The approval in GitHub is what protects the data, not this list.
resource "aws_iam_role_policy" "release" {
  name = "release"
  role = aws_iam_role.release.id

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
        Sid    = "UploadImage"
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability",
          "ecr:BatchGetImage",
          "ecr:CompleteLayerUpload",
          "ecr:DescribeImages",
          "ecr:GetDownloadUrlForLayer",
          "ecr:InitiateLayerUpload",
          "ecr:PutImage",
          "ecr:UploadLayerPart",
        ]
        Resource = aws_ecr_repository.api.arn
      },
      {
        Sid    = "ReadTaskDefinitions"
        Effect = "Allow"
        Action = "ecs:DescribeTaskDefinition"
        # AWS does not allow this action to be limited to one task definition.
        Resource = "*"
      },
      {
        Sid    = "PointTaskDefinitionsAtNewImage"
        Effect = "Allow"
        Action = "ecs:RegisterTaskDefinition"
        Resource = [
          "${local.task_definition_arn_prefix}/${aws_ecs_task_definition.api.family}:*",
          "${local.task_definition_arn_prefix}/${aws_ecs_task_definition.migrate.family}:*",
          "${local.task_definition_arn_prefix}/${aws_ecs_task_definition.create_account.family}:*",
        ]
      },
      {
        Sid      = "RunMigrations"
        Effect   = "Allow"
        Action   = "ecs:RunTask"
        Resource = "${local.task_definition_arn_prefix}/${aws_ecs_task_definition.migrate.family}:*"
        Condition = {
          ArnEquals = { "ecs:cluster" = aws_ecs_cluster.main.arn }
        }
      },
      {
        Sid      = "WatchMigrations"
        Effect   = "Allow"
        Action   = "ecs:DescribeTasks"
        Resource = "arn:aws:ecs:us-east-1:${data.aws_caller_identity.current.account_id}:task/${aws_ecs_cluster.main.name}/*"
      },
      {
        Sid      = "ReleaseApi"
        Effect   = "Allow"
        Action   = ["ecs:DescribeServices", "ecs:UpdateService"]
        Resource = "arn:aws:ecs:us-east-1:${data.aws_caller_identity.current.account_id}:service/${aws_ecs_cluster.main.name}/${aws_ecs_service.api.name}"
      },
      {
        # Without this limit, a release could give its containers a more powerful role.
        Sid      = "UseOnlyTheContainerStartRole"
        Effect   = "Allow"
        Action   = "iam:PassRole"
        Resource = aws_iam_role.start_containers.arn
        Condition = {
          StringEquals = { "iam:PassedToService" = "ecs-tasks.amazonaws.com" }
        }
      },
    ]
  })
}

output "release_role" {
  value = aws_iam_role.release.arn
}
