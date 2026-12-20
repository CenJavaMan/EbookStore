/**
 * Styles shared by the owner's home page and the sales view. Written with Payload's CSS variables (so light and
 * dark both work) plus the brand colours defined in custom.scss (--cs-primary and friends).
 */
const CSS = `
.cs-home, .cs-sales { display: flex; flex-direction: column; gap: 1.75rem; padding-bottom: 2.5rem; }
.cs-home h1, .cs-sales h1 { margin: 0; font-size: 2rem; line-height: 1.15; }
.cs-home h2, .cs-sales h2 { margin: 0; font-size: 1.25rem; }
.cs-sales h3 { margin: 0.25rem 0 0; font-size: 1rem; font-weight: 600; }
.cs-home section, .cs-sales section { display: flex; flex-direction: column; gap: 0.85rem; }
.cs-home__hello { display: flex; justify-content: space-between; align-items: flex-end; gap: 1rem; }
.cs-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 1rem; }
.cs-row { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; }
.cs-muted { color: var(--theme-elevation-600); font-size: 0.85rem; margin: 0; }
.cs-link { color: var(--cs-primary); font-weight: 600; font-size: 0.9rem; text-decoration: none; white-space: nowrap; }
.cs-link:hover { text-decoration: underline; }
.cs-all { margin: 0.5rem 0 0 !important; font-size: 0.8rem !important; text-transform: uppercase; letter-spacing: 0.06em; color: var(--theme-elevation-600); font-family: inherit !important; }
.cs-note { border-top: 1px solid var(--theme-elevation-150); padding-top: 1rem; }
.cs-empty { padding: 2rem; text-align: center; border: 1px dashed var(--theme-elevation-250); border-radius: var(--style-radius-m); color: var(--theme-elevation-600); }
.cs-ok { margin: 0; padding: 0.9rem 1rem; border-radius: var(--style-radius-m); background: var(--theme-success-50); color: var(--theme-success-700); font-weight: 500; }

.cs-button { display: inline-flex; align-items: center; height: 2.4rem; padding: 0 1.1rem; border-radius: 999px; border: 0; background: var(--cs-primary); color: var(--cs-on-primary); font: inherit; font-size: 0.9rem; font-weight: 600; text-decoration: none; cursor: pointer; }
.cs-button:hover { background: var(--cs-primary-hover); }

.cs-actions { display: grid; grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr)); gap: 0.75rem; }
.cs-action { display: flex; flex-direction: column; gap: 0.2rem; padding: 0.9rem 1.1rem; border: 1px solid var(--theme-elevation-150); border-radius: var(--style-radius-m); background: var(--theme-elevation-50); color: var(--theme-text); text-decoration: none; transition: border-color 0.15s, transform 0.15s; }
.cs-action:hover { border-color: var(--cs-primary); transform: translateY(-1px); }
.cs-action__title { font-weight: 700; font-size: 1.02rem; }
.cs-action:first-child { background: var(--cs-primary); border-color: var(--cs-primary); color: var(--cs-on-primary); }
.cs-action:first-child .cs-muted { color: inherit; opacity: 0.85; }

.cs-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(11.5rem, 1fr)); gap: 0.75rem; }
.cs-card { border: 1px solid var(--theme-elevation-150); background: var(--theme-elevation-50); border-radius: var(--style-radius-m); padding: 0.95rem 1.05rem; display: flex; flex-direction: column; gap: 0.15rem; }
.cs-card--lead { background: var(--cs-primary-soft); border-color: var(--cs-primary); }
.cs-card__label { font-size: 0.74rem; color: var(--theme-elevation-700); text-transform: uppercase; letter-spacing: 0.05em; font-weight: 600; }
.cs-card__value { font-size: 1.55rem; font-weight: 700; font-variant-numeric: tabular-nums; font-family: var(--font-fraunces, Georgia), Georgia, serif; }

.cs-columns { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.25rem; }
@media (min-width: 1100px) { .cs-columns { grid-template-columns: minmax(0, 1fr) minmax(0, 1.6fr); } }
.cs-panel { border: 1px solid var(--theme-elevation-150); border-radius: var(--style-radius-m); padding: 1.1rem 1.25rem; background: var(--theme-elevation-50); }
.cs-todo { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.6rem; }
.cs-todo li { display: flex; flex-direction: column; gap: 0.25rem; padding: 0.7rem 0.9rem; border-radius: var(--style-radius-s); border-left: 4px solid var(--theme-elevation-300); background: var(--theme-elevation-0); font-size: 0.92rem; }
.cs-todo--bad { border-left-color: var(--theme-error-500) !important; }
.cs-todo--warn { border-left-color: var(--theme-warning-500) !important; }
.cs-todo--info { border-left-color: var(--cs-primary) !important; }

.cs-periods { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
.cs-periods a, .cs-periods button { display: inline-flex; align-items: center; height: 2.2rem; padding: 0 1rem; border-radius: 999px; border: 1px solid var(--theme-elevation-200); background: var(--theme-elevation-0); color: var(--theme-text); font: inherit; font-size: 0.88rem; text-decoration: none; cursor: pointer; }
.cs-periods a:hover, .cs-periods button:hover { border-color: var(--cs-primary); }
.cs-periods .is-active { background: var(--cs-primary); border-color: var(--cs-primary); color: var(--cs-on-primary); font-weight: 600; }
.cs-range { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin-left: auto; font-size: 0.85rem; }
.cs-range input { height: 2.2rem; padding: 0 0.5rem; border-radius: var(--style-radius-s); border: 1px solid var(--theme-elevation-200); background: var(--theme-input-bg, var(--theme-elevation-0)); color: var(--theme-text); }

.cs-chart { margin: 0; border: 1px solid var(--theme-elevation-150); border-radius: var(--style-radius-m); padding: 1rem; background: var(--theme-elevation-50); }
.cs-chart svg { width: 100%; height: 12rem; display: block; }
.cs-bar { fill: var(--cs-primary); }
.cs-bar--empty { fill: var(--theme-elevation-150); }
.cs-axis { stroke: var(--theme-elevation-300); stroke-width: 1; }
.cs-ticks { display: flex; justify-content: space-between; color: var(--theme-elevation-600); font-size: 0.75rem; margin: 0.25rem 0; font-variant-numeric: tabular-nums; }

.cs-table { width: 100%; border-collapse: collapse; }
.cs-table th, .cs-table td { text-align: left; padding: 0.6rem 0.75rem; border-bottom: 1px solid var(--theme-elevation-150); vertical-align: middle; }
.cs-table th { font-size: 0.72rem; color: var(--theme-elevation-700); text-transform: uppercase; letter-spacing: 0.05em; }
.cs-table .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.cs-table a { color: var(--cs-primary); font-weight: 600; text-decoration: none; }
.cs-table a:hover { text-decoration: underline; }
`

export const AdminStyles = () => <style dangerouslySetInnerHTML={{ __html: CSS }} />
