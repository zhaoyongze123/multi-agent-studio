import { ChatApplication } from '@/applications/chat/ChatApplication';
import { useStudioChatRuntime } from '@/applications/chat/runtime/ChatRuntimeProvider';
import { ErrorState } from '@/components/composite/ErrorState';
import { Skeleton } from '@/components/ui/skeleton';

export function AppChatPage() {
  const { application, appQueryLoading, appQueryError, refetchApp } = useStudioChatRuntime();

  if (appQueryLoading) {
    return (
      <div className="flex flex-1 flex-col gap-4 p-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="min-h-0 flex-1 w-full" />
      </div>
    );
  }

  if (appQueryError || !application) {
    return (
      <div className="p-6">
        <ErrorState
          title="应用加载失败"
          error={appQueryError ?? '未找到对应应用'}
          onRetry={refetchApp}
        />
      </div>
    );
  }

  return <ChatApplication />;
}
