# Makefile — the local quality gate for warehouse-ui-kit.
#
# Every target below mirrors a sensor in .github/workflows/ci.yml, so an
# agent or human has the same `make check`/`make check-all` vocabulary
# used across every repo in the warehouse-systems fleet, including the
# eight Go bounded-context repos.

.PHONY: help install lint typecheck test prop mutation build check-dist dependency-audit check check-all

help:
	@echo "warehouse-ui-kit — local quality gate (targets mirror .github/workflows/ci.yml)"
	@echo ""
	@echo "  help              Print this list of targets (default target)"
	@echo "  install           npm ci"
	@echo "  lint              oxlint"
	@echo "  typecheck         tsc -b --noEmit"
	@echo "  test              vitest run"
	@echo "  prop              property tests only, FC_RUNS=2000 (fast-check; override FC_RUNS)"
	@echo "  mutation          StrykerJS mutation run, incremental (see MUTATION.md)"
	@echo "  build             tsc -b && vite build"
	@echo "  check-dist        the BUILT package: entry points, export list, types, tokens, peers (run after build)"
	@echo "  dependency-audit  npm audit --audit-level=high"
	@echo ""
	@echo "  check             FAST bundle: lint typecheck test build"
	@echo "  check-all         check + dependency-audit — run this before pushing"

install:
	npm ci

lint:
	npm run lint

typecheck:
	npm run typecheck

test:
	npm test

# Same selection as the CI job prop-fuzz. FC_RUNS raises the case count.
prop:
	FC_RUNS=$${FC_RUNS:-2000} npm run test:prop

# StrykerJS mutation run (incremental; see MUTATION.md). Not part of `check`: it takes minutes.
mutation:
	npm run test:mutation

build:
	npm run build

# The built package is what consumers import: scripts/api-surface.json is the export contract.
check-dist: build
	npm run check:dist

dependency-audit:
	npm audit --audit-level=high

# The fast self-correction loop: run this after every change, before committing.
check: lint typecheck test check-dist

# The fuller gate a human runs before pushing.
check-all: check dependency-audit

# --- agent harness (harness-template v3) -----------------------------------
.PHONY: check-fast guide-lint harness-test
# Fast local gate used by the agent Stop hook (this repo's own quick checks).
check-fast: lint typecheck

guide-lint: ## lint agent guides: skills load, references resolve, context budget
	python3 scripts/harness/guide_lint.py

harness-test: ## unit-test the agent hooks (pre/post/stop)
	python3 scripts/harness/test_hook.py
	python3 scripts/harness/test_red_issue.py
