locals {
  # Raise this number to replace the database password.
  database_password_version = 1
}

# Ephemeral values and "_wo" (write-only) settings are never saved in Terraform's
# state, so the password is stored only in Parameter Store.
ephemeral "aws_secretsmanager_random_password" "database" {
  password_length     = 32
  exclude_punctuation = true
}

resource "aws_ssm_parameter" "database_password" {
  name             = "/novagrapple/database-password"
  type             = "SecureString"
  value_wo         = ephemeral.aws_secretsmanager_random_password.database.random_password
  value_wo_version = local.database_password_version
}

# Reading the password back means a retry after a failed run uses the saved password
# instead of generating a different one.
ephemeral "aws_ssm_parameter" "database_password" {
  arn = aws_ssm_parameter.database_password.arn
}

resource "aws_db_subnet_group" "main" {
  name       = "novagrapple"
  subnet_ids = [for subnet in aws_subnet.private : subnet.id]
}

resource "aws_db_instance" "main" {
  identifier     = "novagrapple"
  engine         = "postgres"
  engine_version = "18"
  instance_class = "db.t4g.micro"

  storage_type      = "gp3"
  allocated_storage = 20
  storage_encrypted = true

  db_name             = "novagrapple"
  username            = "novagrapple"
  password_wo         = ephemeral.aws_ssm_parameter.database_password.value
  password_wo_version = local.database_password_version

  db_subnet_group_name   = aws_db_subnet_group.main.name
  vpc_security_group_ids = [aws_security_group.database.id]
  publicly_accessible    = false

  # One copy only. A standby in the second zone would double the cost.
  multi_az = false

  backup_retention_period   = 7
  copy_tags_to_snapshot     = true
  deletion_protection       = true
  final_snapshot_identifier = "novagrapple-final"
}
