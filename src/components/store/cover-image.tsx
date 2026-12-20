import Image from 'next/image'

import { cn } from '@/lib/utils'
import type { CatalogCover } from '@/lib/catalog'

type Props = {
  cover: CatalogCover | null
  title: string
  variant?: 'card' | 'detail'
  priority?: boolean
  /** Browser hint for choosing the right size from the srcset. */
  sizes: string
  className?: string
}

/** Book cover in a fixed 2:3 frame, with a typographic fallback when there is no image. */
export function CoverImage({ cover, title, variant = 'card', priority = false, sizes, className }: Props) {
  const image = cover?.[variant] ?? cover?.card ?? null
  return (
    <div
      className={cn(
        'relative aspect-[2/3] w-full overflow-hidden rounded-md bg-muted shadow-[0_2px_8px_rgb(0_0_0/0.12),0_8px_24px_rgb(0_0_0/0.08)]',
        className,
      )}
    >
      {image ? (
        <Image
          src={image.src}
          alt={cover?.alt || title}
          width={image.width}
          height={image.height}
          sizes={sizes}
          priority={priority}
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          className="flex h-full w-full items-center justify-center bg-gradient-to-br from-secondary to-accent p-4 text-center font-heading text-sm font-semibold text-accent-foreground"
          role="img"
          aria-label={title}
        >
          {title}
        </div>
      )}
    </div>
  )
}
