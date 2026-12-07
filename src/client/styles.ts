/**
 * Minimalist stylesheet strictly aligned with DSH's official General Settings.
 *
 * Every surface, label, and border resolves through `--dsw-alias-*` tokens so light
 * and dark themes match native DSH seamlessly. Interactive controls (Menu, Button,
 * Switch, Input, Pill, SegmentedControl, Tag, HoverCard) and icons come directly from
 * `@deepseek-ai/dsh-client-ui-primitives`.
 */
export const TOOLSEARCH_CSS = `
.dts {
  display: flex;
  flex-direction: column;
  width: 100%;
  padding-bottom: 24px;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 22px;
  box-sizing: border-box;
}

.dts *,
.dts *::before,
.dts *::after {
  box-sizing: border-box;
}

.dts-inline-alert {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  margin-bottom: 8px;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 18px;
}

/* Official General Settings row rhythm */
.dts-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 16px 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}

.dts-row-title {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  font-weight: 400;
  line-height: 22px;
  color: var(--dsw-alias-label-primary);
}

.dts-row-controls {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

/* Official General Settings selector pill */
.dts-selector {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  height: 36px;
  padding: 0 14px;
  border: none;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
  font: inherit;
  font-size: 14px;
  font-weight: 400;
  line-height: 22px;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  white-space: nowrap;
  max-width: 260px;
  transition: background-color 140ms ease;
}

.dts-selector-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (hover: hover) {
  .dts-selector:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dts-selector:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Portaled option menu overrides (rendered under document.body) */
.dts-option-menu {
  max-width: min(340px, calc(100vw - 24px));
}

.dts-option-menu [role='menuitem'] {
  align-items: flex-start;
  padding-block: 7px;
}

.dts-menu-option {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  white-space: normal;
}

.dts-menu-option-head {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.dts-menu-option-title {
  font-size: 13px;
  font-weight: 500;
  line-height: 18px;
  color: var(--dsw-alias-label-primary);
}

.dts-menu-option-desc {
  font-size: 11.5px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
  white-space: normal;
}

/* Numeric stepper backed by official Button primitives */
.dts-stepper {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.dts-stepper-btn {
  width: 28px;
  padding: 0;
}

.dts-stepper-val {
  min-width: 28px;
  text-align: center;
  font-size: 14px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary);
}

/* Flat hairline-separated sections for simulator and live catalog */
.dts-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}

.dts-section.is-last {
  border-bottom: none;
  padding-bottom: 0;
}

.dts-section-heading {
  font-size: 13px;
  font-weight: 500;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
}

.dts-search-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.dts-input-grow {
  flex: 1;
  min-width: 0;
}

.dts .dts-search-input {
  height: 40px;
  padding: 0 14px;
  gap: 8px;
}

.dts .dts-sim-btn {
  height: 40px;
  flex-shrink: 0;
}

.dts-catalog-controls {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.dts-pill-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.dts-tool-list {
  display: flex;
  flex-direction: column;
  max-height: 380px;
  overflow-y: auto;
  padding-right: 2px;
}

.dts-tool-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}

.dts-tool-row:last-child {
  border-bottom: none;
}

.dts-tool-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
  flex: 1;
}

.dts-tool-meta [data-tone='quiet'] {
  padding-inline: 2px;
  font-weight: 400;
}

.dts-tool-name {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 13px;
  font-weight: 500;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
  word-break: break-word;
}

/* Tool description HoverCard (light white surface in light mode, dark in dark mode) */
div:has(> .dts-hover-desc) {
  z-index: 1100;
  border: 0.5px solid var(--dsw-alias-border-l2);
}

[data-hovercard-bridge]:has(+ div > .dts-hover-desc) {
  z-index: 1100;
}

.dts-hover-desc {
  padding: 4px 6px;
  font-size: 12.5px;
  line-height: 19px;
  color: var(--dsw-alias-label-primary);
  white-space: pre-line;
  word-break: break-word;
}

/* Compact segment sizing for dense catalog rows */
.dts-override-control {
  flex-shrink: 0;
}

.dts-override-control [role='tab'] {
  height: 24px;
  padding: 0 10px;
  font-size: 12px;
  line-height: 18px;
}

.dts-empty {
  padding: 24px 0;
  text-align: center;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-tertiary);
}

@media (max-width: 640px) {
  .dts-row {
    gap: 12px;
  }

  .dts-tool-row {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }
}
`;
