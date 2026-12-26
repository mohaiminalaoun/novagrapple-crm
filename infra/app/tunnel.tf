# Cloudflare is the public entrance while CloudFront is unavailable to us. A small
# program, cloudflared, runs next to the API and connects out to Cloudflare, so nothing
# here has to accept connections from the internet.

data "aws_caller_identity" "current" {}

locals {
  # The digest fixes the exact program, because a version label can be moved.
  tunnel_image = "cloudflare/cloudflared:2026.12.2@sha256:1984c699f48667554b8249e4f4953bf3d217ec20a9f6974a3770fb79712087e4"

  # Saved by hand, because Terraform would keep a copy of the token in its state.
  # Anyone who has it can receive our visitors' requests.
  tunnel_token_arn = "arn:aws:ssm:us-east-1:${data.aws_caller_identity.current.account_id}:parameter/novagrapple/tunnel-token"

  tunnel_container = {
    name                   = "tunnel"
    image                  = local.tunnel_image
    command                = ["tunnel", "--no-autoupdate", "run"]
    essential              = true
    readonlyRootFilesystem = true
    environment = [
      # Uses TCP only, so the firewall needs one rule instead of two.
      { name = "TUNNEL_TRANSPORT_PROTOCOL", value = "http2" },
      { name = "TUNNEL_METRICS", value = "127.0.0.1:20241" },
    ]
    secrets = [{ name = "TUNNEL_TOKEN", valueFrom = local.tunnel_token_arn }]
    # Without this, a release could stop the old copy before the new one is connected.
    healthCheck = {
      command     = ["CMD", "cloudflared", "tunnel", "--metrics", "127.0.0.1:20241", "ready"]
      interval    = 15
      timeout     = 5
      retries     = 3
      startPeriod = 30
    }
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.api.name
        "awslogs-region"        = "us-east-1"
        "awslogs-stream-prefix" = "tunnel"
      }
    }
  }
}

resource "aws_vpc_security_group_egress_rule" "tunnel_to_cloudflare" {
  security_group_id = aws_security_group.api.id
  description       = "Tunnel connections to Cloudflare"
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = 7844
  to_port           = 7844
}

resource "aws_vpc_security_group_egress_rule" "tunnel_to_load_balancer" {
  security_group_id            = aws_security_group.api.id
  description                  = "Requests from the tunnel to the load balancer"
  referenced_security_group_id = aws_security_group.load_balancer.id
  ip_protocol                  = "tcp"
  from_port                    = 80
  to_port                      = 80
}

resource "aws_vpc_security_group_ingress_rule" "load_balancer_from_tunnel" {
  security_group_id            = aws_security_group.load_balancer.id
  description                  = "Requests from the tunnel"
  referenced_security_group_id = aws_security_group.api.id
  ip_protocol                  = "tcp"
  from_port                    = 80
  to_port                      = 80
}

# The tunnel needs this as its service address in Cloudflare.
output "load_balancer_address" {
  value = "http://${aws_lb.api.dns_name}"
}
