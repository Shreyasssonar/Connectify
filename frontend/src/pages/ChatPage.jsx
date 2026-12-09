import { useWallpaper } from "../context/wallpaper";
import { useChatStore } from "../store/useChatStore";
import { useAuthStore } from "../store/useAuthStore";
import { useSelectedConversation } from "../hooks/useSelectedConversation";
import { useEffect } from "react";
import ChatSidebar from "../components/chat/ChatSidebar";
import { ChatHeader } from "../components/chat/ChatHeader";
import { MessageList } from "../components/chat/MessageList";
import { ChatComposer } from "../components/chat/ChatComposer";
import { ForwardMessageModal } from "../components/chat/ForwardMessageModal";
import { CreateGroupModal } from "../components/chat/CreateGroupModal";
import { GroupInfoPanel } from "../components/chat/GroupInfoPanel";
import { IncomingCallModal } from "../components/call/IncomingCallModal";
import { OutgoingCallModal } from "../components/call/OutgoingCallModal";
import { ActiveCallScreen } from "../components/call/ActiveCallScreen";
import { CallHistory } from "../components/call/CallHistory";
import { useCallStore } from "../store/useCallStore";

function ChatPage() {
  const { frameStyle } = useWallpaper();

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

    // cleanup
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
    <div className="flex h-dvh flex-col overflow-hidden p-2 sm:p-3 md:p-8" style={frameStyle}>
      <div className="mx-auto flex w-full max-w-6xl flex-1 overflow-hidden rounded-2xl border border-border bg-background text-foreground">
        <ChatSidebar />

        <div
          className={`flex-1 flex-col overflow-hidden ${
            !isLargeScreen && !activeConversationId ? "hidden lg:flex" : "flex"
          }`}
        >
          <ChatHeader />
          <MessageList />

          {activeConversation ? <ChatComposer /> : null}
        </div>
        <GroupInfoPanel />
      </div>
      <ForwardMessageModal />
      <CreateGroupModal />
      <IncomingCallModal />
      <OutgoingCallModal />
      <ActiveCallScreen />
      <CallHistory />
    </div>
  );
}
export default ChatPage;
