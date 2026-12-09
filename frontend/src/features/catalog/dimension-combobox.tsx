"use client";

import { CheckIcon, ChevronsUpDownIcon, PlusIcon } from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { useId, useState } from "react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import { normalizeName as normalize } from "./normalize-name";

export interface DimensionOption {
  id: number;
  name: string;
  isActive: boolean;
}

/**
 * Compares names the way the database does (utf8mb4_unicode_ci): ignoring
 * case, accents and surrounding spaces.
 */
export function sameName(a: string, b: string): boolean {
  return normalize(a) === normalize(b);
}

/** The existing dimension the text names, if any. */
export function findDimension<T extends DimensionOption>(
  options: T[],
  text: string,
): T | undefined {
  return options.find((option) => sameName(option.name, text));
}

type Item =
  | { kind: "option"; option: DimensionOption; disabled: boolean }
  | { kind: "create"; name: string; disabled: false };

interface DimensionComboboxProps extends Omit<
  React.ComponentProps<"input">,
  "value" | "onChange" | "role"
> {
  options: DimensionOption[];
  /**
   * The dimension the tag is in now. It stays selectable even when inactive;
   * other inactive dimensions are shown but cannot be chosen.
   */
  currentId?: number;
  value: string;
  onChange: (value: string) => void;
}

/**
 * Text input with a list of the existing dimensions. Typing filters them; a
 * name that matches none offers "Crear dimensión". The value is always the
 * text: the form resolves it to an existing dimension or a new one on save.
 *
 * The list opens in a popover, so the dialog's scrolling body cannot clip it.
 */
export function DimensionCombobox({
  options,
  currentId,
  value,
  onChange,
  onBlur,
  className,
  ...props
}: DimensionComboboxProps) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const text = value.trim();
  const term = normalize(value);
  const matches = options.filter((option) =>
    normalize(option.name).includes(term),
  );
  const exact = findDimension(options, value);
  const items: Item[] = [
    ...matches.map(
      (option): Item => ({
        kind: "option",
        option,
        disabled: !option.isActive && option.id !== currentId,
      }),
    ),
    ...(text !== "" && !exact
      ? [{ kind: "create", name: text, disabled: false } as const]
      : []),
  ];
  const enabled = items.flatMap((item, index) =>
    item.disabled ? [] : [index],
  );
  const expanded = open && items.length > 0;
  const activeItem = expanded ? items[active] : undefined;
  const optionId = (index: number) => `${listId}-${index}`;

  function close() {
    setOpen(false);
    setActive(-1);
  }

  function choose(item: Item) {
    if (item.disabled) return;
    onChange(item.kind === "option" ? item.option.name : item.name);
    close();
  }

  /** Highlights the next choosable option, skipping the disabled ones. */
  function move(step: 1 | -1) {
    if (enabled.length === 0) {
      setOpen(true);
      return;
    }
    if (!expanded || active === -1) {
      setOpen(true);
      setActive(step > 0 ? enabled[0]! : enabled[enabled.length - 1]!);
      return;
    }
    const position = enabled.indexOf(active);
    const next = (position + step + enabled.length) % enabled.length;
    setActive(enabled[next]!);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        move(1);
        break;
      case "ArrowUp":
        event.preventDefault();
        move(-1);
        break;
      case "Home":
      case "End":
        // With the list closed, the keys move the caret as usual.
        if (expanded && enabled.length > 0) {
          event.preventDefault();
          setActive(
            event.key === "Home" ? enabled[0]! : enabled[enabled.length - 1]!,
          );
        }
        break;
      case "Enter":
        // Only a highlighted option is chosen; otherwise the form submits.
        if (activeItem) {
          event.preventDefault();
          choose(activeItem);
        }
        break;
      case "Tab":
        // Commits the highlighted option; the focus still moves on.
        if (activeItem) {
          choose(activeItem);
        }
        break;
      case "Escape":
        if (expanded) {
          close();
        }
        break;
    }
  }

  return (
    <PopoverPrimitive.Root
      open={expanded}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <PopoverPrimitive.Anchor asChild>
        <div className="relative">
          <Input
            {...props}
            role="combobox"
            aria-expanded={expanded}
            aria-controls={expanded ? listId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={
              activeItem ? optionId(items.indexOf(activeItem)) : undefined
            }
            autoComplete="off"
            className={cn("h-9 pr-8", className)}
            value={value}
            onChange={(event) => {
              onChange(event.target.value);
              setOpen(true);
              setActive(-1);
            }}
            onClick={() => setOpen(true)}
            onKeyDown={handleKeyDown}
            onBlur={(event) => {
              close();
              onBlur?.(event);
            }}
          />
          <ChevronsUpDownIcon
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
        </div>
      </PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          asChild
          align="start"
          sideOffset={4}
          collisionPadding={8}
          // The focus stays in the input while the list is open.
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <ul
            id={listId}
            role="listbox"
            aria-label="Dimensiones"
            className="z-50 max-h-[min(15rem,var(--radix-popover-content-available-height))] w-(--radix-popover-trigger-width) overflow-y-auto rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md"
          >
            {items.map((item, index) => {
              const selected =
                item.kind === "option" && exact?.id === item.option.id;
              return (
                <li
                  key={item.kind === "option" ? item.option.id : "create"}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === active}
                  aria-disabled={item.disabled || undefined}
                  className={cn(
                    "flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5",
                    index === active && "bg-accent text-accent-foreground",
                    item.disabled && "text-muted-foreground opacity-60",
                  )}
                  // Keeps the focus in the input, so the blur does not close
                  // the list before the click lands.
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => {
                    if (!item.disabled) setActive(index);
                  }}
                  onClick={() => choose(item)}
                >
                  {item.kind === "option" ? (
                    <>
                      <CheckIcon
                        aria-hidden="true"
                        className={cn("size-4", !selected && "invisible")}
                      />
                      <span className="truncate">
                        {item.option.isActive
                          ? item.option.name
                          : `${item.option.name} (inactiva)`}
                      </span>
                    </>
                  ) : (
                    <>
                      <PlusIcon aria-hidden="true" className="size-4" />
                      <span className="truncate">
                        Crear dimensión “{item.name}”
                      </span>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
