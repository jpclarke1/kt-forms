#!/bin/bash
#
# process-issues.sh - Batch process GitHub issues with Claude Code
#
# Each issue is processed in a fresh Claude session for clean context.
#
# Usage:
#   ./scripts/process-issues.sh 1 2 3        # Process issues #1, #2, #3
#   ./scripts/process-issues.sh 1 2 3 --dry  # Dry run (show what would happen)
#

set -e

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Parse arguments
DRY_RUN=false
ISSUES=()

for arg in "$@"; do
    if [[ "$arg" == "--dry" ]]; then
        DRY_RUN=true
    else
        ISSUES+=("$arg")
    fi
done

# Check if any issues provided
if [ ${#ISSUES[@]} -eq 0 ]; then
    echo -e "${RED}Error: No issue numbers provided${NC}"
    echo ""
    echo "Usage: $0 <issue1> [issue2] [issue3] ... [--dry]"
    echo ""
    echo "Examples:"
    echo "  $0 1 2 3           # Process issues #1, #2, #3"
    echo "  $0 5 --dry         # Dry run for issue #5"
    exit 1
fi

# Check if claude is available
if ! command -v claude &> /dev/null; then
    echo -e "${RED}Error: 'claude' command not found${NC}"
    echo "Please ensure Claude Code CLI is installed and in your PATH"
    exit 1
fi

# Summary
echo -e "${BLUE}=====================================${NC}"
echo -e "${BLUE}  GitHub Issue Batch Processor${NC}"
echo -e "${BLUE}=====================================${NC}"
echo ""
echo -e "Issues to process: ${GREEN}${ISSUES[*]}${NC}"
echo -e "Dry run: ${YELLOW}$DRY_RUN${NC}"
echo ""

if [ "$DRY_RUN" = true ]; then
    echo -e "${YELLOW}DRY RUN MODE - No changes will be made${NC}"
    echo ""
    for issue in "${ISSUES[@]}"; do
        echo -e "Would run: ${BLUE}claude -p \"/github-issue $issue\"${NC}"
    done
    echo ""
    echo -e "${YELLOW}Remove --dry flag to execute${NC}"
    exit 0
fi

# Process each issue
TOTAL=${#ISSUES[@]}
CURRENT=0
SUCCEEDED=()
FAILED=()

for issue in "${ISSUES[@]}"; do
    ((CURRENT++))
    echo ""
    echo -e "${BLUE}=====================================${NC}"
    echo -e "${BLUE}  Processing Issue #$issue ($CURRENT/$TOTAL)${NC}"
    echo -e "${BLUE}=====================================${NC}"
    echo ""

    # Run claude with the github-issue skill
    # Using -p for print mode (non-interactive, exits after completion)
    if claude -p "/github-issue $issue"; then
        echo ""
        echo -e "${GREEN}Issue #$issue completed successfully${NC}"
        SUCCEEDED+=("$issue")
    else
        echo ""
        echo -e "${RED}Issue #$issue failed${NC}"
        FAILED+=("$issue")
    fi

    # Brief pause between issues
    if [ $CURRENT -lt $TOTAL ]; then
        echo ""
        echo -e "${YELLOW}Pausing 2 seconds before next issue...${NC}"
        sleep 2
    fi
done

# Final summary
echo ""
echo -e "${BLUE}=====================================${NC}"
echo -e "${BLUE}  Batch Processing Complete${NC}"
echo -e "${BLUE}=====================================${NC}"
echo ""
echo -e "Total: $TOTAL issues"
echo -e "${GREEN}Succeeded: ${#SUCCEEDED[@]} (${SUCCEEDED[*]:-none})${NC}"
echo -e "${RED}Failed: ${#FAILED[@]} (${FAILED[*]:-none})${NC}"
echo ""

# Exit with error if any failed
if [ ${#FAILED[@]} -gt 0 ]; then
    exit 1
fi
