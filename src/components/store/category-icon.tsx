import { BookOpenText, CakeSlice, ChefHat, Coffee, Salad, Soup, Utensils, UtensilsCrossed } from 'lucide-react'
import type { ReactElement } from 'react'

type Draw = (className?: string) => ReactElement

// Category names are entered in the admin, so the icon is chosen from keywords in the slug.
const RULES: [RegExp, Draw][] = [
  [/chef|professional|restaurant|technique/, (c) => <ChefHat className={c} aria-hidden />],
  [/bak|dessert|pastry|cake|bread|sweet/, (c) => <CakeSlice className={c} aria-hidden />],
  [/drink|coffee|tea|beverage|cocktail/, (c) => <Coffee className={c} aria-hidden />],
  [/health|vegan|vegetarian|plant|diet|salad/, (c) => <Salad className={c} aria-hidden />],
  [/everyday|home|weeknight|quick|easy/, (c) => <UtensilsCrossed className={c} aria-hidden />],
  [/culture|travel|story|history|memoir|writing/, (c) => <BookOpenText className={c} aria-hidden />],
  [/indonesia|asian|cuisine|soup|regional/, (c) => <Soup className={c} aria-hidden />],
]

const fallback: Draw = (c) => <Utensils className={c} aria-hidden />

export function CategoryIcon({ slug, className }: { slug: string; className?: string }) {
  const draw = RULES.find(([pattern]) => pattern.test(slug))?.[1] ?? fallback
  return draw(className)
}
