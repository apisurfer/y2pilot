# The extension's tasks. Run `make` to list them. Based on the stack's baseline Makefile
# (../../../stack/Makefile): targets call the tools in node_modules/.bin directly.

SHELL := /bin/bash
.DEFAULT_GOAL := help

# The name and tagline in `make help` come from "name" and "description" in package.json.
PROJECT := $(shell sed -nE 's/^  "name": "(.*)",?$$/\1/p' package.json)
TAGLINE := $(shell sed -nE 's/^  "description": "(.*)",?$$/\1/p' package.json)
VERSION := $(shell sed -nE 's/^  "version": "(.*)",?$$/\1/p' package.json)

BIN := node_modules/.bin

# pnpm installs the Node version pinned in package.json devEngines into node_modules/.bin.
# Tools start with `#!/usr/bin/env node`, so that folder has to come first on PATH.
export PATH := $(CURDIR)/$(BIN):$(PATH)

# LOCAL=1 points the extension at the local API (`pnpm worker:dev` in the repo root)
# and the local web app (`pnpm dev`). Without it, the extension uses y2pilot.com.
ifeq ($(LOCAL),1)
export VITE_API_URL := http://localhost:8787
export VITE_SITE_URL := http://localhost:3000
endif

# The popup and the service worker build as ES modules. The content script can't load
# modules, so it builds on its own into a single classic script.
VITE_APP := $(BIN)/vite build
VITE_CONTENT := $(BIN)/vite build --config vite.content.config.ts

.PHONY: help install dev build package lint lint-fix typecheck test test-watch \
	format format-check check clean

# Sections come from `##@ Name` lines, targets from `target: ## description`.
# Colors only when stdout is a terminal and NO_COLOR is unset.
help:
	@if [ -t 1 ] && [ -z "$${NO_COLOR:-}" ]; then \
		bold=$$'\033[1m'; dim=$$'\033[2m'; cyan=$$'\033[36m'; reset=$$'\033[0m'; \
	fi; \
	printf "%s%s%s %s· %s%s\n\n" "$$bold" "$(PROJECT)" "$$reset" "$$dim" "$(TAGLINE)" "$$reset"; \
	printf "Usage: make %s<target>%s\n" "$$cyan" "$$reset"; \
	awk -v bold="$$bold" -v cyan="$$cyan" -v reset="$$reset" ' \
		/^##@ / { printf "\n%s%s%s\n", bold, substr($$0, 5), reset; next } \
		/^[a-zA-Z0-9_-]+:.*## / { \
			split($$0, parts, ":.*## "); \
			printf "  %s%-14s%s %s\n", cyan, parts[1], reset, parts[2] \
		}' $(MAKEFILE_LIST)

##@ Development

# pnpm downloads the Node and pnpm versions pinned in package.json devEngines.
install: ## Install dependencies from the lockfile
	@command -v pnpm >/dev/null || { echo "pnpm not found: install it with 'npm install -g pnpm'"; exit 1; }
	pnpm install --frozen-lockfile

# Load dist/ once in chrome://extensions ("Load unpacked"), then reload the extension
# there after each change.
dev: ## Rebuild dist/ on every change [LOCAL=1 uses the local API and web app]
	rm -rf dist
	trap 'kill 0' EXIT; $(VITE_APP) --watch --mode development & $(VITE_CONTENT) --watch --mode development & wait

build: ## Build the extension into dist/ [LOCAL=1 uses the local API and web app]
	rm -rf dist
	$(VITE_APP)
	$(VITE_CONTENT)

package: build ## Zip dist/ for the Chrome Web Store
	rm -f $(PROJECT)-$(VERSION).zip
	cd dist && zip -qr ../$(PROJECT)-$(VERSION).zip .
	@echo "Wrote $(PROJECT)-$(VERSION).zip"

##@ Quality

lint: ## Lint with oxlint
	$(BIN)/oxlint

lint-fix: ## Lint and apply safe fixes
	$(BIN)/oxlint --fix

typecheck: ## Typecheck the extension and the build configs with tsrs
	$(BIN)/tsrs -p tsconfig.json --noEmit
	$(BIN)/tsrs -p tsconfig.node.json --noEmit

test: ## Run the tests once [ARGS=src/lib]
	$(BIN)/vitest run $(ARGS)

test-watch: ## Run the tests in watch mode
	$(BIN)/vitest

format: ## Format with oxfmt
	$(BIN)/oxfmt

format-check: ## Check formatting without writing
	$(BIN)/oxfmt --check

check: lint typecheck test format-check build ## Lint, typecheck, test, check formatting and build

##@ Housekeeping

clean: ## Remove build output, caches and packages
	rm -rf dist coverage *.zip
