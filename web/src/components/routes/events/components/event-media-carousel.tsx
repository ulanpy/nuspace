import { useState } from "react"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { ResilientImage } from "@/components/shared/media/resilient-image"

export function EventMediaCarousel({
  images,
  alt,
}: {
  images: readonly string[]
  alt: string
}) {
  const [index, setIndex] = useState(0)
  const move = (offset: number) => {
    setIndex((current) => (current + offset + images.length) % images.length)
  }

  return (
    <section
      className="space-y-2"
      aria-roledescription="carousel"
      aria-label="Event posters"
    >
      <div className="group relative aspect-3/4 overflow-hidden bg-board-placeholder shadow-[0_1px_2px_rgb(0_0_0/0.3)] ring-1 ring-board-ink/15">
        <ResilientImage
          src={images[index]}
          alt={`${alt}, poster ${index + 1} of ${images.length}`}
          eager={index === 0}
          className="object-contain"
          containerClassName="absolute inset-0 bg-transparent"
        />
        {images.length > 1 && (
          <>
            <span
              className="absolute top-2 right-2 rounded-tile border border-board-rule bg-board-paper/95 px-2 py-0.5 text-caption font-medium text-board-ink tabular-nums shadow-xs"
              aria-label={`Poster ${index + 1} of ${images.length}`}
            >
              {index + 1} / {images.length}
            </span>
            <button
              type="button"
              onClick={() => move(-1)}
              className="absolute top-1/2 left-2 grid size-10 -translate-y-1/2 place-items-center rounded-tile border border-board-rule bg-board-paper/95 text-board-ink shadow-sm transition-colors hover:bg-board-note focus-visible:ring-2 focus-visible:ring-board-ink focus-visible:outline-none sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
              aria-label="Previous poster"
            >
              <ChevronLeftIcon className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => move(1)}
              className="absolute top-1/2 right-2 grid size-10 -translate-y-1/2 place-items-center rounded-tile border border-board-rule bg-board-paper/95 text-board-ink shadow-sm transition-colors hover:bg-board-note focus-visible:ring-2 focus-visible:ring-board-ink focus-visible:outline-none sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
              aria-label="Next poster"
            >
              <ChevronRightIcon className="size-4" aria-hidden />
            </button>
          </>
        )}
      </div>
      {images.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {images.map((image, thumbnailIndex) => (
            <button
              key={image}
              type="button"
              aria-label={`Show poster ${thumbnailIndex + 1}`}
              aria-current={thumbnailIndex === index ? "true" : undefined}
              onClick={() => setIndex(thumbnailIndex)}
              className={cn(
                "h-16 w-12 shrink-0 overflow-hidden rounded-tile border border-board-rule bg-board-placeholder ring-2 ring-transparent outline-none focus-visible:ring-board-ink",
                thumbnailIndex === index && "border-primary ring-primary"
              )}
            >
              <img src={image} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
