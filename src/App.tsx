import { useEffect } from 'react';
import { flushEditor, useApp } from './state/useApp';
import { LibraryScreen } from './screens/LibraryScreen';
import { EditorScreen } from './screens/EditorScreen';
import { ProjectTransition } from './components/ProjectTransition';

import { Component, type ReactNode } from 'react';

class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  private reset = () => {
    try {
      indexedDB.deleteDatabase('pixeluv');
      localStorage.clear();
    } catch {
      // ignore
    }
    location.reload();
  };

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="splash" style={{ gap: 16, padding: 24 }}>
        <div className="splash-logo">Little Squirrel</div>
        <div className="splash-sub">启动失败，可能是本地数据损坏</div>
        <button className="primary" style={{ width: '100%', maxWidth: 240 }} onClick={() => location.reload()}>
          重试
        </button>
        <button className="chipbtn danger" style={{ width: '100%', maxWidth: 240 }} onClick={this.reset}>
          清空本地数据并重启
        </button>
        <p className="muted" style={{ maxWidth: 260, textAlign: 'center' }}>
          清空会删除本机工程，请谨慎操作。
        </p>
      </div>
    );
  }
}

export function App() {
  const ready = useApp((s) => s.ready);
  const screen = useApp((s) => s.screen);
  const activeId = useApp((s) => s.activeId);
  const toast = useApp((s) => s.toast);
  const transition = useApp((s) => s.transition);
  const hydrate = useApp((s) => s.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    const tag = { dshRoot: true };
    if (!history.state?.dshRoot) history.pushState(tag, '');
    const onPop = () => {
      const st = useApp.getState();
      if (st.screen === 'editor' || st.sheet) {
        if (st.screen === 'editor') {
          // 返回键会卸载编辑器，未到期的自动保存定时器随之被清掉；先让编辑器立即落盘，再走反向转场
          flushEditor();
          st.requestClose();
        } else {
          st.setSheet(null);
        }
        history.pushState(tag, '');
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // 退场期间把目标页先挂到下层：挂载耗时与退场重叠，量落点时它已经就位
  const preMountEditor = transition?.kind === 'open' && transition.phase === 'exit';
  const preMountLibrary = transition?.kind === 'close' && transition.phase === 'exit';
  const showEditor = screen === 'editor' || preMountEditor;
  const showLibrary = screen === 'library' || preMountLibrary;

  return (
    <div className="app-shell">
      {!ready ? (
        <div className="splash">
          <div className="splash-logo">Little Squirrel</div>
          <div className="splash-sub">像素绘制工具</div>
        </div>
      ) : (
        <>
          {showEditor && <EditorScreen key={activeId ?? 'editor'} />}
          {showLibrary && <LibraryScreen />}
        </>
      )}
      <ProjectTransition />
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

export function Root() {
  return (
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  );
}
