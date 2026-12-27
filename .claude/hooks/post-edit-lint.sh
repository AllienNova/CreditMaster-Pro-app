#!/bin/bash
# Hook: Run the appropriate linter after Edit/Write events.
# Event: PostToolUse (Edit|Write)
# Non-blocking: reports lint output as additional context to Claude.
#
# Stack detection: picks the linter based on file extension.
# Skips silently if no linter is configured for that file type.

INPUT=$(cat)
FILE_PATH=$(echo "$INPUT" | jq -r '.tool_input.file_path // .tool_input.path // ""' 2>/dev/null)

# No file path → nothing to lint.
[ -z "$FILE_PATH" ] && exit 0
[ ! -f "$FILE_PATH" ] && exit 0

# Lint from the repository (or worktree) that holds the file, whatever folder
# the session is in. Files outside any repository are not linted.
ROOT=$(git -C "$(dirname "$FILE_PATH")" rev-parse --show-toplevel 2>/dev/null) || exit 0
cd "$ROOT" || exit 0

LINT_CMD=""
case "$FILE_PATH" in
  *.ts|*.tsx|*.js|*.jsx|*.mjs|*.cjs)
    # The same config and rules as each package's own `lint` script. The web one
    # needs --rulesdir: without it every file reports the local rules as missing.
    export ESLINT_USE_FLAT_CONFIG=false
    case "$FILE_PATH" in
      */mobile-app/*) cd mobile-app || exit 0; LINT_CMD="node_modules/.bin/eslint --quiet" ;;
      *) LINT_CMD="node_modules/.bin/eslint --quiet --rulesdir eslint-rules" ;;
    esac
    [ -x node_modules/.bin/eslint ] || exit 0
    ;;
  *.py)
    if command -v ruff >/dev/null 2>&1; then
      LINT_CMD="ruff check"
    fi
    ;;
  *.rs)
    LINT_CMD="cargo clippy --quiet"
    ;;
  *.go)
    if command -v golangci-lint >/dev/null 2>&1; then
      LINT_CMD="golangci-lint run"
    fi
    ;;
  *.dart)
    LINT_CMD="dart analyze"
    ;;
esac

[ -z "$LINT_CMD" ] && exit 0

LINT_OUTPUT=$($LINT_CMD "$FILE_PATH" 2>&1)
LINT_EXIT=$?

if [ $LINT_EXIT -ne 0 ]; then
  LINT_SHORT=$(echo "$LINT_OUTPUT" | head -25)
  jq -n --arg lint "$LINT_SHORT" --arg cmd "$LINT_CMD" '{
    "hookSpecificOutput": {
      "hookEventName": "PostToolUse",
      "additionalContext": ("Linter (" + $cmd + ") reported issues after edit. Fix before proceeding:\n" + $lint)
    }
  }'
fi

exit 0
