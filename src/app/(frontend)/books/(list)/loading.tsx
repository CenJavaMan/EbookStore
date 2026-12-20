import { Skeleton } from '@/components/ui/skeleton'
import { getMessages } from '@/lib/i18n/server'

export default async function Loading() {
  const { t } = await getMessages()
  return (
    <div className="flex flex-col gap-8" aria-busy="true" aria-label={t.loadingBooks}>
      <Skeleton className="h-9 w-48" />
      <Skeleton className="h-9 w-full max-w-md" />
      <ul className="grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
        {Array.from({ length: 12 }, (_, i) => (
          <li key={i} className="flex flex-col gap-3">
            <Skeleton className="aspect-[2/3] w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </li>
        ))}
      </ul>
    </div>
  )
}
