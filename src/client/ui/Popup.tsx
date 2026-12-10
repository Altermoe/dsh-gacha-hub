import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'

type OpenPopup = string | undefined
const PopupContext = createContext<
  readonly [OpenPopup, Dispatch<SetStateAction<OpenPopup>>] | undefined
>(undefined)

export function PopupScope({ children }: { children: ReactNode }) {
  const state = useState<OpenPopup>()
  return <PopupContext.Provider value={state}>{children}</PopupContext.Provider>
}

export function updateOpenPopup(current: OpenPopup, id: string, open: boolean): OpenPopup {
  if (open) return id
  return current === id ? undefined : current
}

export function usePopup(enabled = true) {
  const id = useId()
  const scope = useContext(PopupContext)
  const standalone = useState<OpenPopup>()
  const [active, setActive] = scope ?? standalone

  useEffect(() => {
    if (!enabled) return
    return () => setActive((current) => updateOpenPopup(current, id, false))
  }, [enabled, id, setActive])

  return {
    open: enabled && active === id,
    onOpenChange(open: boolean) {
      if (!open || enabled) setActive((current) => updateOpenPopup(current, id, open))
    },
  }
}

export function keepPopupUntilBackdropClick(event: CustomEvent<{ originalEvent: PointerEvent }>) {
  if (
    event.detail.originalEvent.button === 0 &&
    event.target instanceof Element &&
    event.target.classList.contains('gh-popup-backdrop')
  ) {
    event.preventDefault()
  }
}

// DSH's docked panes explicitly enable pointer events. Use a portaled surface
// to consume outside clicks even where the host overrides Radix's body lock.
export const PopupBackdrop = forwardRef<HTMLDivElement, { onClose: () => void }>(
  function PopupBackdrop({ onClose }, ref) {
    const pressed = useRef(false)

    return (
      <div
        ref={ref}
        aria-hidden="true"
        className="gh-popup-backdrop"
        onPointerDown={(event) => {
          pressed.current = event.isPrimary && event.button === 0
        }}
        onPointerCancel={() => {
          pressed.current = false
        }}
        onClick={(event) => {
          event.stopPropagation()
          // Touch can dispatch the opening tap's click to the newly mounted backdrop.
          if (pressed.current) onClose()
          pressed.current = false
        }}
      />
    )
  },
)
