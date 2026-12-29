import { useEffect, useState } from 'react';
import { Sheet } from './Sheets';
import { useApp } from '../state/useApp';
import { daysLeft } from '../core/trash';
import { formatProjectDate } from '../core/dates';
import { TRASH_RETENTION_DAYS } from '../core/limits';

/** 回收站：删除的工程保留若干天，可恢复或永久删除；到期条目在打开时清理 */
export function TrashSheet() {
  const trash = useApp((s) => s.trash);
  const restoreFromTrash = useApp((s) => s.restoreFromTrash);
  const deleteForever = useApp((s) => s.deleteForever);
  const emptyTrash = useApp((s) => s.emptyTrash);
  const purgeExpiredTrash = useApp((s) => s.purgeExpiredTrash);
  const showToast = useApp((s) => s.showToast);
  const [confirm, setConfirm] = useState<null | 'empty' | string>(null);

  useEffect(() => {
    purgeExpiredTrash();
  }, [purgeExpiredTrash]);

  const target =
    confirm && confirm !== 'empty' ? (trash.find((p) => p.id === confirm) ?? null) : null;

  return (
    <Sheet title="回收站">
      <p className="muted" style={{ marginTop: 0 }}>
        {`删除的工程会保留 ${TRASH_RETENTION_DAYS} 天，到期自动清理。`}
      </p>

      {confirm && (
        <div className="row" style={{ borderBottom: 0 }}>
          <span style={{ flex: 1 }}>
            {confirm === 'empty'
              ? '确定清空回收站？无法恢复。'
              : `确定永久删除「${target?.name ?? ''}」？无法恢复。`}
          </span>
          <button className="chipbtn" onClick={() => setConfirm(null)}>
            取消
          </button>
          <button
            className="chipbtn danger"
            onClick={() => {
              if (confirm === 'empty') {
                emptyTrash();
                showToast('已清空回收站');
              } else {
                deleteForever(confirm);
                showToast('已永久删除');
              }
              setConfirm(null);
            }}
          >
            永久删除
          </button>
        </div>
      )}

      {trash.length === 0 ? (
        <p className="muted">回收站是空的</p>
      ) : (
        <>
          {trash.map((p) => (
            <div className="row" key={p.id}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {p.name}
                  {p.kind === 'folder' ? '（文件夹）' : ''}
                </div>
                <div className="muted">
                  {`删除于 ${formatProjectDate(p.deletedAt ?? '')} · 剩余 ${daysLeft(p.deletedAt)} 天`}
                </div>
              </div>
              <button
                className="chipbtn"
                onClick={() => {
                  restoreFromTrash(p.id);
                  showToast('已恢复');
                }}
              >
                恢复
              </button>
              <button className="chipbtn danger" onClick={() => setConfirm(p.id)}>
                永久删除
              </button>
            </div>
          ))}
          <div className="row" style={{ borderBottom: 0 }}>
            <button className="chipbtn danger" onClick={() => setConfirm('empty')}>
              清空回收站
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}
