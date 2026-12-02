import { Bell, Check, X } from 'lucide-react';
import type { NotificationItem } from '../types/splms.ts';

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: NotificationItem[];
  onMarkRead: (id: number) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onOpenProject: (projectId: number) => void;
}

export function NotificationsDrawer({
  open,
  onClose,
  notifications,
  onMarkRead,
  onMarkAllRead,
  onOpenProject,
}: NotificationsDrawerProps) {
  if (!open) return null;

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/30">
      <div className="w-full max-w-md bg-white border-l border-slate-200 h-full flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-slate-700" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Notifications
            </h2>
            {unreadCount > 0 && (
              <span className="text-xs font-mono tabular-nums text-[#1E3A8A] font-medium">
                ({unreadCount} unread)
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            {unreadCount > 0 && (
              <button
                onClick={onMarkAllRead}
                className="text-xs font-medium text-[#1E3A8A] hover:underline cursor-pointer"
              >
                Mark all read
              </button>
            )}
            <button
              onClick={onClose}
              aria-label="Close notifications"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
          {notifications.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-700">No notifications yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Proposal reviews, viva schedules, and supervisor feedback appear here.
              </p>
            </div>
          ) : (
            notifications.map((item) => (
              <div
                key={item.id}
                className={`p-5 transition-colors ${
                  item.isRead ? 'bg-white' : 'bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      {item.message}
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-400 mt-2">
                      {new Date(item.createdAt).toLocaleString()}
                    </p>
                  </div>
                  {!item.isRead && (
                    <button
                      onClick={() => onMarkRead(item.id)}
                      title="Mark as read"
                      className="p-1.5 text-slate-500 hover:text-[#1E3A8A] rounded border border-slate-200 bg-white shrink-0 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {item.projectId && (
                  <button
                    onClick={() => {
                      onOpenProject(item.projectId!);
                      onClose();
                    }}
                    className="mt-3 text-xs font-medium text-[#1E3A8A] hover:underline cursor-pointer"
                  >
                    Open Project Workspace
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
