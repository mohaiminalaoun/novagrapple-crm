#!/usr/bin/env bash
# Updates the database, then moves the API to a new image.
# Usage: release-api.sh <image>
set -euo pipefail

IMAGE=$1
CLUSTER=novagrapple
SERVICE=novagrapple-api
SITE=https://crm.novagrapple.com

fail() {
  echo "::error::$1"
  exit 1
}

# Copies the job's newest settings, which Terraform manages, and changes only the image.
# Prints the address of the new version.
register_with_new_image() {
  local family=$1 container=$2 current updated
  current=$(aws ecs describe-task-definition --task-definition "$family" \
    --query taskDefinition --output json) || return 1
  updated=$(jq --arg container "$container" --arg image "$IMAGE" '
    (.containerDefinitions[] | select(.name == $container) | .image) = $image
    # AWS adds these itself and refuses them as input.
    | del(.taskDefinitionArn, .revision, .status, .requiresAttributes, .compatibilities,
          .registeredAt, .registeredBy)' <<<"$current") || return 1
  aws ecs register-task-definition --cli-input-json "$updated" \
    --query taskDefinition.taskDefinitionArn --output text
}

run_migrations() {
  local definition network started task stopped exit_code
  definition=$(register_with_new_image novagrapple-migrate migrate)
  network=$(aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" \
    --query 'services[0].networkConfiguration' --output json)
  started=$(aws ecs run-task --cluster "$CLUSTER" --task-definition "$definition" \
    --launch-type FARGATE --network-configuration "$network" --output json)
  task=$(jq -r '.tasks[0].taskArn // empty' <<<"$started")
  if [ -z "$task" ]; then
    fail "AWS did not start the migration: $(jq -r '.failures[0].reason' <<<"$started")"
  fi

  echo "Migration started: ${task##*/}"
  if ! aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$task"; then
    fail "The migration may still be running. Check it on AWS before releasing again."
  fi
  stopped=$(aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$task" --output json)
  exit_code=$(jq -r '.tasks[0].containers[0].exitCode' <<<"$stopped")
  if [ "$exit_code" != 0 ]; then
    # This repository's logs are public, so the database's own messages stay on AWS.
    fail "The migration failed ($(jq -r '.tasks[0].stoppedReason' <<<"$stopped")). The API was not changed. See the log group /novagrapple/api on AWS, stream migrate/migrate/${task##*/}."
  fi
  echo "Migrations finished"
}

release_api() {
  local definition previous state
  definition=$(register_with_new_image novagrapple-api api)
  previous=$(aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" \
    --query 'services[0].taskDefinition' --output text)
  echo "Moving the API from ${previous##*/} to ${definition##*/}"
  echo "To go back: aws ecs update-service --region us-east-1 --cluster $CLUSTER --service $SERVICE --task-definition ${previous##*/}"
  aws ecs update-service --cluster "$CLUSTER" --service "$SERVICE" \
    --task-definition "$definition" >/dev/null

  # Follows this version by name. If it cannot start, AWS goes back to the previous one,
  # and the service then looks healthy again.
  for _ in $(seq 80); do
    sleep 15
    state=$(aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" \
      --query "services[0].deployments[?taskDefinition=='$definition'].rolloutState | [0]" \
      --output text)
    case $state in
      COMPLETED)
        echo "The API is running the new version"
        return
        ;;
      IN_PROGRESS) ;;
      *) fail "The new version did not start, so AWS is keeping ${previous##*/}." ;;
    esac
  done
  fail "The new version is still starting after 20 minutes. Check the service on AWS."
}

# AWS's health check does not use the database. This made-up login does: the API has to
# look it up to refuse it with a 401.
check_api() {
  local status
  for _ in $(seq 6); do
    status=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 \
      -H 'Cookie: session=release-check' "$SITE/api/auth/me" || true)
    if [ "$status" = 401 ]; then
      echo "The API answers and can read the database"
      return
    fi
    sleep 5
  done
  fail "The new API is running but answered $status instead of 401. Go back with the command above."
}

run_migrations
release_api
check_api

# "npm run account:create:aws" uses the newest version of this job.
register_with_new_image novagrapple-create-account create-account >/dev/null
