import { useCallback, useEffect, useState } from "react";
import { INITIAL_STATE } from "../constants";
import type { Entry, Settings, State } from "../types";

export interface ToastState {
  message: string;
  canUndo?: boolean;
}

export function usePasteletState() {
  const [state, setState] = useState<State>(INITIAL_STATE);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const api = window.pastelet;

  // Refresh relative timestamps every 30s only while window is visible
  useEffect(() => {
    const refreshIfVisible = () => {
      if (!document.hidden) setNow(Date.now());
    };
    const timer = setInterval(refreshIfVisible, 30000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, []);

  // Load initial state & subscribe to main-process updates
  useEffect(() => {
    if (!api) {
      setLoading(false);
      return;
    }
    let active = true;
    api
      .state()
      .then((s) => {
        if (active) {
          setState(s);
          setLoading(false);
        }
      })
      .catch((e) => {
        setToast({ message: String(e) });
        setLoading(false);
      });
    const off = api.onChange((s) => {
      setState(s);
      setNow(Date.now());
    });
    return () => {
      active = false;
      off();
    };
  }, [api]);

  // Apply theme & motion attributes to <html>
  useEffect(() => {
    document.documentElement.dataset.theme = state.settings.theme;
  }, [state.settings.theme]);

  useEffect(() => {
    document.documentElement.dataset.motion = state.settings.animations
      ? "on"
      : "off";
  }, [state.settings.animations]);

  // Subtle window reveal transition
  useEffect(() => {
    if (loading || !state.settings.animations) return;
    let animation: Animation | undefined;
    const appear = () => {
      animation?.cancel();
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      animation = document
        .querySelector(".app-shell")
        ?.animate([{ opacity: 0.45 }, { opacity: 1 }], {
          duration: 160,
          easing: "ease-out",
        });
    };
    appear();
    const off = api?.onAppear(appear);
    return () => {
      off?.();
      animation?.cancel();
    };
  }, [api, loading, state.settings.animations]);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  const run = useCallback(
    async <T,>(
      task: () => Promise<T>,
      message?: string,
      withUndo = false,
    ): Promise<T | undefined> => {
      try {
        const result = await task();
        if (message && result !== false) {
          setToast({ message, canUndo: withUndo });
        }
        return result;
      } catch (e) {
        setToast({ message: e instanceof Error ? e.message : String(e) });
        return undefined;
      }
    },
    [],
  );

  const updateSettings = useCallback(
    async (patch: Partial<Settings>) => {
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
      }));
      if (!api) return;
      try {
        await api.settings(patch);
      } catch (e) {
        try {
          const fresh = await api.state();
          setState(fresh);
        } catch {}
        throw e;
      }
    },
    [api],
  );

  const copyEntry = useCallback(
    (entry: Entry, plain = false) => {
      if (!api) return;
      run(
        () => api.copy(entry.id, plain),
        plain ? "已复制为纯文本" : "已复制，可粘贴到其他应用",
      );
    },
    [api, run],
  );

  const pasteEntry = useCallback(
    (entry: Entry, plain = false) => {
      if (!api) return;
      run(
        () => api.paste(entry.id, plain),
        plain ? "已按纯文本粘贴到原窗口" : "已发送粘贴到原窗口",
      );
    },
    [api, run],
  );

  const activateEntry = useCallback(
    (entry: Entry, plain = false) => {
      if (!api) return;
      const shouldPaste =
        state.settings.autoPaste &&
        state.autoPasteSupported &&
        state.canPaste;
      if (shouldPaste) {
        pasteEntry(entry, plain);
      } else {
        copyEntry(entry, plain);
      }
    },
    [
      api,
      copyEntry,
      pasteEntry,
      state.autoPasteSupported,
      state.canPaste,
      state.settings.autoPaste,
    ],
  );

  const copyTextValue = useCallback(async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setToast({ message: `已复制 ${label}：${value}` });
    } catch {
      setToast({ message: "无法写入剪贴板" });
    }
  }, []);

  const toggleFavorite = useCallback(
    (entry: Entry) => {
      if (!api) return;
      run(() => api.update(entry.id, { favorite: !entry.favorite }));
    },
    [api, run],
  );

  const updateEntry = useCallback(
    (
      id: string,
      patch: Partial<Pick<Entry, "title" | "favorite" | "tags">>,
    ) => {
      if (!api) return Promise.resolve(undefined);
      return run(() => api.update(id, patch));
    },
    [api, run],
  );

  const removeEntry = useCallback(
    (entry: Entry) => {
      if (!api) return Promise.resolve(undefined);
      return run(() => api.remove(entry.id), "记录已删除", true);
    },
    [api, run],
  );

  const undoRemove = useCallback(() => {
    if (!api) return;
    run(() => api.undo(), "已恢复刚才删除的记录");
  }, [api, run]);

  const clearHistory = useCallback(() => {
    if (!api) return;
    run(() => api.clear(), "未收藏历史已清空", true);
  }, [api, run]);

  const exportHistory = useCallback(() => {
    if (!api) return;
    run(() => api.export(), "历史备份已导出");
  }, [api, run]);

  const dismissWindow = useCallback(() => {
    if (!api) return;
    run(() => api.dismiss());
  }, [api, run]);

  return {
    api,
    state,
    loading,
    now,
    toast,
    setToast,
    updateSettings,
    copyEntry,
    pasteEntry,
    activateEntry,
    copyTextValue,
    toggleFavorite,
    updateEntry,
    removeEntry,
    undoRemove,
    clearHistory,
    exportHistory,
    dismissWindow,
  };
}
