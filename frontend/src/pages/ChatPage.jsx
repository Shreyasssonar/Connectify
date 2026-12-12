import { useEffect, useState } from "react";
import { AppShell } from "../components/layout/AppShell";
import ChatSidebar from "../components/chat/ChatSidebar";
import { ChatHeader } from "../components/chat/ChatHeader";
import { MessageList } from "../components/chat/MessageList";
import { ChatComposer } from "../components/chat/ChatComposer";
import { ForwardMessageModal } from "../components/chat/ForwardMessageModal";
import { CreateGroupModal } from "../components/chat/CreateGroupModal";
import { RightInfoPanel } from "../components/chat/RightInfoPanel";
import { IncomingCallModal } from "../components/call/IncomingCallModal";
import { OutgoingCallModal } from "../components/call/OutgoingCallModal";
import { ActiveCallScreen } from "../components/call/ActiveCallScreen";
import { CallHistory } from "../components/call/CallHistory";
import { useChatStore } from "../store/useChatStore";
import { useAuthStore } from "../store/useAuthStore";
import { useCallStore } from "../store/useCallStore";
import { useSelectedConversation } from "../hooks/useSelectedConversation";

function ChatPage({ initialFilter = "all" }) {
  const [isInfoPanelOpen, setIsInfoPanelOpen] = useState(true);

  const getConversations = useChatStore((state) => state.getConversations);
  const getMessages = useChatStore((state) => state.getMessages);
  const getPinnedMessages = useChatStore((state) => state.getPinnedMessages);
  const getUsers = useChatStore((state) => state.getUsers);
  const subscribeToMessages = useChatStore((state) => state.subscribeToMessages);
  const unsubscribeFromMessages = useChatStore((state) => state.unsubscribeFromMessages);
  const subscribeToGroupEvents = useChatStore((state) => state.subscribeToGroupEvents);
  const unsubscribeFromGroupEvents = useChatStore((state) => state.unsubscribeFromGroupEvents);
  const subscribeToCallEvents = useCallStore((state) => state.subscribeToCallEvents);
  const unsubscribeFromCallEvents = useCallStore((state) => state.unsubscribeFromCallEvents);
  const socket = useAuthStore((state) => state.socket);

  const { activeConversation, activeConversationId, isLargeScreen } = useSelectedConversation();

  useEffect(() => {
    getUsers();
    getConversations();
  }, [getConversations, getUsers]);

  useEffect(() => {
    subscribeToGroupEvents();
    subscribeToCallEvents();
    return () => {
      unsubscribeFromGroupEvents();
      unsubscribeFromCallEvents();
    };
  }, [
    subscribeToGroupEvents,
    unsubscribeFromGroupEvents,
    subscribeToCallEvents,
    unsubscribeFromCallEvents,
    socket,
  ]);

  useEffect(() => {
    if (!activeConversationId) return;

    getMessages(activeConversationId);
    getPinnedMessages(activeConversationId);
    subscribeToMessages(activeConversationId);

    return () => unsubscribeFromMessages();
  }, [
    getMessages,
    getPinnedMessages,
    activeConversationId,
    subscribeToMessages,
    unsubscribeFromMessages,
    socket,
  ]);

  return (
    <AppShell
      fullBleed
      title={initialFilter === "groups" ? "Groups" : "Chats"}
      hideMobileBottomNav={Boolean(!isLargeScreen && activeConversationId)}
    >
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <ChatSidebar initialFilter={initialFilter} />

        <div
          className={`flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--ca-bg-deep)]/40 ${
            !isLargeScreen && !activeConversationId ? "hidden lg:flex" : "flex"
          }`}
        >
          <ChatHeader
            isInfoPanelOpen={isInfoPanelOpen}
            onToggleInfoPanel={() => setIsInfoPanelOpen((v) => !v)}
          />
          <MessageList />

          {activeConversation ? <ChatComposer /> : null}
        </div>

        <RightInfoPanel
          isOpen={isInfoPanelOpen}
          onClose={() => setIsInfoPanelOpen(false)}
        />
      </div>

      <ForwardMessageModal />
      <CreateGroupModal />
      <IncomingCallModal />
      <OutgoingCallModal />
      <ActiveCallScreen />
      <CallHistory />
    </AppShell>
  );
}
export default ChatPage;
