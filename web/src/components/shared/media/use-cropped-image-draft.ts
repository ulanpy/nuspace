import { useEffect, useRef, useState } from "react"

import { cropImageFile, validateImage } from "@/lib/media"

export type ImageDraftChoice =
  | { kind: "unchanged" }
  | { kind: "remove" }
  | { kind: "upload"; file: File }

/**
 * Shared local draft state for image-crop dialogs (1:1 avatar and 3:1 banner).
 */
export function useCroppedImageDraft({
  current,
  targetWidth,
  targetHeight,
}: {
  current: string | null
  targetWidth: number
  targetHeight: number
}) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const requestIdRef = useRef(0)
  const mountedRef = useRef(true)
  const [previewUrl, setPreviewUrl] = useState<string | null>(current)
  const [choice, setChoice] = useState<ImageDraftChoice>({ kind: "unchanged" })
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [objectUrl])

  const pickFile = async (file: File | undefined) => {
    if (!file) return
    const problem = validateImage(file)
    if (problem) {
      setError(problem)
      return
    }
    const requestId = ++requestIdRef.current
    setError(null)
    setIsProcessing(true)
    try {
      const cropped = await cropImageFile(file, { targetWidth, targetHeight })
      const nextUrl = URL.createObjectURL(cropped)
      if (!mountedRef.current || requestId !== requestIdRef.current) {
        URL.revokeObjectURL(nextUrl)
        return
      }
      setObjectUrl(nextUrl)
      setPreviewUrl(nextUrl)
      setChoice({ kind: "upload", file: cropped })
    } catch {
      if (!mountedRef.current || requestId !== requestIdRef.current) return
      setError("Could not read that image. Try another file.")
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setIsProcessing(false)
      }
    }
  }

  const remove = () => {
    requestIdRef.current += 1
    setIsProcessing(false)
    setError(null)
    setObjectUrl(null)
    setPreviewUrl(null)
    setChoice({ kind: "remove" })
  }

  return {
    inputRef,
    previewUrl,
    choice,
    error,
    isProcessing,
    pickFile,
    remove,
  }
}
