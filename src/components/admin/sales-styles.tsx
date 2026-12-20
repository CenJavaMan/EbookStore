/** Styles for the sales view, written with Payload's own CSS variables so light and dark mode both work. */
const CSS = `
.cs-sales { display: flex; flex-direction: column; gap: 1.5rem; padding-bottom: 3rem; }
.cs-sales h1 { margin: 0; }
.cs-sales h2 { margin: 1rem 0 0.25rem; }
.cs-sales h3 { margin: 0.5rem 0 0; font-size: 1rem; font-weight: 600; }
.cs-sales section { display: flex; flex-direction: column; gap: 0.75rem; }
.cs-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 1rem; }
.cs-muted { color: var(--theme-elevation-600); font-size: 0.85rem; margin: 0; }
.cs-note { border-top: 1px solid var(--theme-elevation-150); padding-top: 1rem; }
.cs-empty { padding: 2rem; text-align: center; border: 1px dashed var(--theme-elevation-200); border-radius: 8px; color: var(--theme-elevation-600); }
.cs-button, .cs-periods a, .cs-periods button { display: inline-flex; align-items: center; height: 2.25rem; padding: 0 1rem; border-radius: 999px; border: 1px solid var(--theme-elevation-200); background: var(--theme-elevation-0); color: var(--theme-text); font: inherit; font-size: 0.9rem; text-decoration: none; cursor: pointer; }
.cs-button { background: var(--theme-text); color: var(--theme-bg); border-color: var(--theme-text); }
.cs-periods { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
.cs-periods .is-active { background: var(--theme-elevation-150); font-weight: 600; }
.cs-range { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin-left: auto; font-size: 0.85rem; }
.cs-range input { height: 2.25rem; padding: 0 0.5rem; border-radius: 6px; border: 1px solid var(--theme-elevation-200); background: var(--theme-input-bg, var(--theme-elevation-0)); color: var(--theme-text); }
.cs-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr)); gap: 0.75rem; }
.cs-card { border: 1px solid var(--theme-elevation-150); background: var(--theme-elevation-50); border-radius: 10px; padding: 0.9rem 1rem; display: flex; flex-direction: column; gap: 0.15rem; }
.cs-card--lead { background: var(--theme-elevation-100); border-color: var(--theme-elevation-250); }
.cs-card__label { font-size: 0.8rem; color: var(--theme-elevation-700); text-transform: uppercase; letter-spacing: 0.04em; }
.cs-card__value { font-size: 1.5rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.cs-chart { margin: 0; border: 1px solid var(--theme-elevation-150); border-radius: 10px; padding: 1rem; background: var(--theme-elevation-50); }
.cs-chart svg { width: 100%; height: 12rem; display: block; }
.cs-bar { fill: #b4502b; }
.cs-bar--empty { fill: var(--theme-elevation-150); }
.cs-axis { stroke: var(--theme-elevation-300); stroke-width: 1; }
.cs-ticks { display: flex; justify-content: space-between; color: var(--theme-elevation-600); font-size: 0.75rem; margin: 0.25rem 0; font-variant-numeric: tabular-nums; }
.cs-table { width: 100%; border-collapse: collapse; }
.cs-table th, .cs-table td { text-align: left; padding: 0.6rem 0.75rem; border-bottom: 1px solid var(--theme-elevation-150); vertical-align: top; }
.cs-table th { font-size: 0.8rem; color: var(--theme-elevation-700); text-transform: uppercase; letter-spacing: 0.04em; }
.cs-table .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
`

export const SalesStyles = () => <style dangerouslySetInnerHTML={{ __html: CSS }} />
