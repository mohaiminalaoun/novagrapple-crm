# The load balancer and the database each need subnets in two zones, even though
# we run only one copy of the API and the database.
# CloudFront cannot reach a private load balancer in zone use1-az3, which is us-east-1e
# in our account. The letters differ between accounts, so check the zone IDs first.
locals {
  public_subnets = {
    us-east-1a = "10.0.0.0/24"
    us-east-1b = "10.0.1.0/24"
  }
  private_subnets = {
    us-east-1a = "10.0.10.0/24"
    us-east-1b = "10.0.11.0/24"
  }
}

resource "aws_vpc" "main" {
  cidr_block           = "10.0.0.0/16"
  enable_dns_hostnames = true

  tags = { Name = "novagrapple" }
}

resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id

  tags = { Name = "novagrapple" }
}

# For the API. It needs the internet to download its image and send logs, and a NAT
# gateway for private subnets would cost over $30 a month.
resource "aws_subnet" "public" {
  for_each = local.public_subnets

  vpc_id            = aws_vpc.main.id
  availability_zone = each.key
  cidr_block        = each.value

  tags = { Name = "novagrapple-public-${each.key}" }
}

# For the load balancer and the database.
resource "aws_subnet" "private" {
  for_each = local.private_subnets

  vpc_id            = aws_vpc.main.id
  availability_zone = each.key
  cidr_block        = each.value

  tags = { Name = "novagrapple-private-${each.key}" }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }

  tags = { Name = "novagrapple-public" }
}

# Has no route to the internet, which is what makes the subnets private.
resource "aws_route_table" "private" {
  vpc_id = aws_vpc.main.id

  tags = { Name = "novagrapple-private" }
}

resource "aws_route_table_association" "public" {
  for_each = aws_subnet.public

  subnet_id      = each.value.id
  route_table_id = aws_route_table.public.id
}

resource "aws_route_table_association" "private" {
  for_each = aws_subnet.private

  subnet_id      = each.value.id
  route_table_id = aws_route_table.private.id
}
