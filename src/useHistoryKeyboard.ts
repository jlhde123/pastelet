import { useEffect, type RefObject } from "react";
import type { Entry } from "./types";

interface Options {
  search: RefObject<HTMLInputElement | null>;
  dialog: RefObject<HTMLDialogElement | null>;
  entries: Entry[];
  detail: string | null;
  query: string;
  canUndo: boolean;
  switchCategory: (step: number) => void;
  clearSearch: () => void;
  preview: (id: string | null) => void;
  activate: (entry: Entry, plain?: boolean) => void;
  copy: (entry: Entry, plain?: boolean) => void;
  remove: (entry: Entry) => Promise<unknown>;
  toggleFavorite: (entry: Entry) => void;
  undo: () => void;
  toggleSidebar: () => void;
  openSettings: () => void;
  hide: () => void;
}

function findVerticalNeighbor(
  buttons: HTMLButtonElement[],
  currentIndex: number,
  direction: 1 | -1,
): number {
  const current = buttons[currentIndex];
  const rect = current.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) {
    const cards = current.closest(".cards");
    const cols =
      cards && !cards.classList.contains("list-view")
        ? Math.max(1, getComputedStyle(cards).gridTemplateColumns.split(/\s+/).length)
        : 1;
    return Math.max(0, Math.min(buttons.length - 1, currentIndex + direction * cols));
  }

  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const rowThreshold = Math.max(12, rect.height * 0.45);

  let bestIndex = -1;
  let bestRowDist = Infinity;
  let bestColDist = Infinity;

  for (let i = 0; i < buttons.length; i++) {
    if (i === currentIndex) continue;
    const r = buttons[i].getBoundingClientRect();
    const cy = r.top + r.height / 2;
    const dy = (cy - centerY) * direction;
    if (dy <= rowThreshold) continue;

    const cx = r.left + r.width / 2;
    const dx = Math.abs(cx - centerX);

    if (
      dy < bestRowDist - rowThreshold ||
      (Math.abs(dy - bestRowDist) <= rowThreshold && dx < bestColDist)
    ) {
      bestRowDist = dy;
      bestColDist = dx;
      bestIndex = i;
    }
  }

  if (bestIndex >= 0) return bestIndex;
  return direction > 0 ? buttons.length - 1 : 0;
}

export function useHistoryKeyboard(options: Options) {
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      const {
        search,
        dialog,
        entries,
        detail,
        query,
        canUndo,
        clearSearch,
        preview,
        activate,
        copy,
        remove,
        toggleFavorite,
        undo,
        toggleSidebar,
        openSettings,
        hide,
      } = options;

      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.keyCode === 229 ||
        dialog.current?.open
      ) {
        return;
      }

      if (e.ctrlKey && !e.altKey && !e.metaKey && e.key === "Tab") {
        e.preventDefault();
        options.switchCategory(e.shiftKey ? -1 : 1);
        return;
      }

      const el = document.activeElement;
      const onSearch = el === search.current;
      const inOtherInput =
        !onSearch &&
        (el instanceof HTMLInputElement ||
          el instanceof HTMLTextAreaElement ||
          el instanceof HTMLSelectElement);

      // Quick activate top 9 visible items via Alt+1 .. Alt+9
      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        !inOtherInput &&
        (/^Digit[1-9]$/.test(e.code) || /^[1-9]$/.test(e.key))
      ) {
        const num = /^Digit[1-9]$/.test(e.code)
          ? Number(e.code.slice(5))
          : Number(e.key);
        const targetEntry = entries[num - 1];
        if (targetEntry) {
          e.preventDefault();
          if (!e.repeat) activate(targetEntry, false);
        }
        return;
      }

      const buttons = Array.from(
        document.querySelectorAll<HTMLButtonElement>(".card-main"),
      );
      const index = buttons.findIndex((button) => button === el);

      const focus = (i: number) => {
        if (!buttons.length) return;
        const clamped = Math.max(0, Math.min(i, buttons.length - 1));
        const button = buttons[clamped];
        button?.focus({ preventScroll: true });
        button?.scrollIntoView({ block: "nearest", inline: "nearest" });
        // Real-time detail sync if inspector is currently open
        if (detail && entries[clamped]) {
          preview(entries[clamped].id);
        }
      };

      if (e.key === "Escape") {
        if (inOtherInput && el instanceof HTMLElement) {
          e.preventDefault();
          el.blur();
          return;
        }
        e.preventDefault();
        if (e.repeat) return;
        if (detail) {
          const prevDetail = detail;
          preview(null);
          const i = entries.findIndex((entry) => entry.id === prevDetail);
          if (i >= 0 && buttons[i]) {
            buttons[i].focus({ preventScroll: true });
            buttons[i].scrollIntoView({ block: "nearest", inline: "nearest" });
          } else {
            search.current?.focus();
          }
        } else if (query) {
          clearSearch();
          search.current?.focus();
        } else {
          hide();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (!e.shiftKey && lower === "k") {
          e.preventDefault();
          search.current?.focus();
          search.current?.select();
          return;
        }
        if (!e.shiftKey && e.key === ",") {
          e.preventDefault();
          openSettings();
          return;
        }
        if (!e.shiftKey && lower === "b") {
          e.preventDefault();
          toggleSidebar();
          return;
        }
        if (
          !e.shiftKey &&
          lower === "z" &&
          canUndo &&
          (!onSearch || !query) &&
          !inOtherInput
        ) {
          e.preventDefault();
          if (!e.repeat) undo();
          return;
        }
        if (!e.shiftKey && lower === "d" && !inOtherInput) {
          const current =
            index >= 0
              ? entries[index]
              : detail
                ? entries.find((item) => item.id === detail)
                : undefined;
          if (current) {
            e.preventDefault();
            if (!e.repeat) toggleFavorite(current);
          }
          return;
        }
        if (index >= 0 && lower === "c" && entries[index]) {
          e.preventDefault();
          if (!e.repeat) copy(entries[index], e.shiftKey);
          return;
        }
        if (
          !e.shiftKey &&
          e.key === "Backspace" &&
          !onSearch &&
          !inOtherInput
        ) {
          const currentIdx =
            index >= 0
              ? index
              : detail
                ? entries.findIndex((item) => item.id === detail)
                : -1;
          if (currentIdx >= 0 && entries[currentIdx]) {
            e.preventDefault();
            if (!e.repeat) {
              const target = entries[currentIdx];
              const nextFocusIdx =
                currentIdx < entries.length - 1 ? currentIdx : currentIdx - 1;
              remove(target).then(() => {
                requestAnimationFrame(() => {
                  const updatedButtons = Array.from(
                    document.querySelectorAll<HTMLButtonElement>(".card-main"),
                  );
                  if (updatedButtons.length && nextFocusIdx >= 0) {
                    updatedButtons[
                      Math.min(nextFocusIdx, updatedButtons.length - 1)
                    ]?.focus();
                  } else {
                    search.current?.focus();
                  }
                });
              });
            }
          }
          return;
        }
        return;
      }

      if (inOtherInput) return;
      if (e.altKey || e.metaKey || e.ctrlKey) return;

      const activeIndex =
        index >= 0
          ? index
          : detail && !onSearch
            ? entries.findIndex((entry) => entry.id === detail)
            : -1;

      if (!onSearch && activeIndex < 0) return;
      if (!buttons.length) return;

      if (e.key === "Enter" && (onSearch || index >= 0)) {
        e.preventDefault();
        const entry = entries[onSearch ? 0 : index];
        if (!e.repeat && entry) activate(entry, e.shiftKey);
        return;
      }

      if (e.shiftKey) return;

      if (onSearch) {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          focus(e.key === "ArrowDown" ? 0 : buttons.length - 1);
        }
        return;
      }

      if ((e.key === "Delete" || e.key === "Backspace") && entries[activeIndex]) {
        e.preventDefault();
        if (!e.repeat) {
          const target = entries[activeIndex];
          const nextFocusIdx =
            activeIndex < entries.length - 1 ? activeIndex : activeIndex - 1;
          remove(target).then(() => {
            requestAnimationFrame(() => {
              const updatedButtons = Array.from(
                document.querySelectorAll<HTMLButtonElement>(".card-main"),
              );
              if (updatedButtons.length && nextFocusIdx >= 0) {
                updatedButtons[
                  Math.min(nextFocusIdx, updatedButtons.length - 1)
                ]?.focus();
              } else {
                search.current?.focus();
              }
            });
          });
        }
        return;
      }

      if (e.key === " " && index >= 0) {
        e.preventDefault();
        if (!e.repeat && entries[index]) {
          preview(entries[index].id);
          requestAnimationFrame(() =>
            document
              .querySelector<HTMLButtonElement>(".detail-header button")
              ?.focus(),
          );
        }
        return;
      }

      if (e.key === "ArrowDown") {
        e.preventDefault();
        const inList = !!buttons[activeIndex]?.closest(".cards.list-view");
        focus(
          inList
            ? activeIndex + 1
            : findVerticalNeighbor(buttons, activeIndex, 1),
        );
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        const inList = !!buttons[activeIndex]?.closest(".cards.list-view");
        focus(
          inList
            ? activeIndex - 1
            : findVerticalNeighbor(buttons, activeIndex, -1),
        );
        return;
      }

      const moves: Record<string, number> = {
        ArrowRight: activeIndex + 1,
        ArrowLeft: activeIndex - 1,
        Home: 0,
        End: buttons.length - 1,
      };
      if (Object.hasOwn(moves, e.key)) {
        e.preventDefault();
        focus(moves[e.key]);
      }
    }

    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [options]);
}
