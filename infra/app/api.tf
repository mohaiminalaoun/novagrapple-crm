# Private, so the only way in from the internet is through CloudFront or the tunnel.
resource "aws_lb" "api" {
  name               = "novagrapple-api"
  internal           = true
  load_balancer_type = "application"
  subnets            = [for subnet in aws_subnet.private : subnet.id]
  security_groups    = [aws_security_group.load_balancer.id]

  # The API keeps idle connections open for 65 seconds, which must stay longer than this.
  idle_timeout = 60

  drop_invalid_header_fields = true
}

resource "aws_lb_target_group" "api" {
  name        = "novagrapple-api"
  vpc_id      = aws_vpc.main.id
  target_type = "ip"
  protocol    = "HTTP"
  port        = local.api_port

  # How long an old copy gets to finish its requests before it is stopped.
  deregistration_delay = 30

  health_check {
    # Not /health/ready: AWS replaces copies that fail this check, and replacing the
    # API would not fix a database outage.
    path                = "/health/live"
    interval            = 15
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }
}

resource "aws_lb_listener" "api" {
  load_balancer_arn = aws_lb.api.arn
  protocol          = "HTTP"
  port              = 80

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.api.arn
  }
}

resource "aws_ecs_task_definition" "api" {
  family                   = "novagrapple-api"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 512
  memory                   = 1024
  execution_role_arn       = aws_iam_role.start_containers.arn

  # Keep earlier versions, so AWS can go back to one if a release fails.
  skip_destroy = true

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "ARM64"
  }

  container_definitions = jsonencode([local.tunnel_container, {
    name                   = "api"
    image                  = local.api_image
    essential              = true
    readonlyRootFilesystem = true
    portMappings           = [{ containerPort = local.api_port }]
    environment = [
      { name = "DATABASE_URL", value = local.database_url },
      # The load balancer, plus the tunnel or CloudFront in front of it. A wrong number
      # would make the login limits count the wrong address.
      { name = "TRUSTED_PROXY_COUNT", value = "2" },
    ]
    secrets = [{ name = "PGPASSWORD", valueFrom = aws_ssm_parameter.database_password.arn }]
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.api.name
        "awslogs-region"        = "us-east-1"
        "awslogs-stream-prefix" = "api"
      }
    }
  }])
}

resource "aws_ecs_service" "api" {
  name            = "novagrapple-api"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.api.arn
  launch_type     = "FARGATE"
  desired_count   = 1

  # A release starts the new copy first and stops the old one once the new one is healthy.
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  # Goes back to the previous version when a new one cannot start.
  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  health_check_grace_period_seconds = 30
  wait_for_steady_state             = true

  network_configuration {
    subnets          = [for subnet in aws_subnet.public : subnet.id]
    security_groups  = [aws_security_group.api.id]
    assign_public_ip = true
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.api.arn
    container_name   = "api"
    container_port   = local.api_port
  }

  # AWS refuses a service whose target group has no load balancer yet, and a container
  # cannot start before its role has permissions.
  depends_on = [aws_lb_listener.api, aws_iam_role_policy.start_containers]

  # Releases choose the version. Without this, Terraform would put an old one back.
  lifecycle {
    ignore_changes = [task_definition]
  }
}
