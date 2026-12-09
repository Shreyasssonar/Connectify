import { Avatar, Button } from "@heroui/react";
import {
  ChevronLeftIcon,
  HistoryIcon,
  InfoIcon,
  PhoneIcon,
  PinIcon,
  SearchIcon,
  VideoIcon,
  Volume2Icon,
  VolumeXIcon,
  XIcon,
} from "lucide-react";
import { AppLogo } from "../AppLogo";
import { AvatarWithOnlineIndicator } from "./AvatarWithOnlineIndicator";

import { ThemePresetPicker } from "../ThemePresetPicker";

import { ThemeToggle } from "../ThemeToggle";
import { WallpaperPicker } from "../WallpaperPicker";

import { useChatStore } from "../../store/useChatStore";
import { useCallStore } from "../../store/useCallStore";
import { useSelectedConversation } from "../../hooks/useSelectedConversation";

export function ChatHeader() {
  const isSoundEnabled = useChatStore((state) => state.isSoundEnabled);
  const setActiveConversationId = useChatStore((state) => state.setActiveConversationId);
  const setSoundEnabled = useChatStore((state) => state.setSoundEnabled);
  const pinnedMessages = useChatStore((state) => state.pinnedMessages);
  const isPinsPanelOpen = useChatStore((state) => state.isPinsPanelOpen);
  const togglePinsPanel = useChatStore((state) => state.togglePinsPanel);
  const isSearchOpen = useChatStore((state) => state.isSearchOpen);
  const toggleSearchPanel = useChatStore((state) => state.toggleSearchPanel);
  const isGroupInfoOpen = useChatStore((state) => state.isGroupInfoOpen);
  const setGroupInfoOpen = useChatStore((state) => state.setGroupInfoOpen);
  const initiateCall = useCallStore((state) => state.initiateCall);
  const callState = useCallStore((state) => state.callState);
  const setHistoryOpen = useCallStore((state) => state.setHistoryOpen);

  const { activeConversation, isLargeScreen } = useSelectedConversation();
  const typingNames = activeConversation?.typingNames || [];
  const typingLabel =
    typingNames.length === 1
      ? `${typingNames[0]} is typing...`
      : typingNames.length > 1
        ? `${typingNames.length} people typing...`
        : "";

  return (
    <header className="sticky top-0 z-10 flex shrink-0 flex-wrap items-center gap-1 border-b border-border px-1.5 py-1.5 sm:gap-2 sm:px-2 sm:py-2">
      {activeConversation && !isLargeScreen ? (
        <Button
          variant="ghost"
          size="sm"
          isIconOnly
          className="shrink-0"
          onPress={() => setActiveConversationId(null)}
        >
          <ChevronLeftIcon className="size-6" strokeWidth={2.25} />
        </Button>
      ) : null}

      {activeConversation ? (
        <>
          <AvatarWithOnlineIndicator isOnline={activeConversation.peer.isOnline ?? true}>
            <Avatar className="size-9 shrink-0">
              <Avatar.Image
                alt={activeConversation.peer.name}
                src={activeConversation.peer.avatarUrl}
              />
              <Avatar.Fallback className="text-sm font-medium">
                {activeConversation.peer.initials}
              </Avatar.Fallback>
            </Avatar>
          </AvatarWithOnlineIndicator>

          <div className="min-w-0 flex-1 text-center sm:text-left">
            <p className="truncate text-[15px] font-semibold leading-tight">
              {activeConversation.peer.name}
            </p>
            <p className="truncate text-xs text-muted">
              {typingLabel ? (
                <span className="font-medium text-accent">{typingLabel}</span>
              ) : activeConversation.type === "GROUP" ? (
                <span>{activeConversation.peer.subtitle}</span>
              ) : activeConversation.peer.isOnline ? (
                <span className="font-medium text-success">Online</span>
              ) : (
                "Offline"
              )}
            </p>
          </div>
        </>
      ) : (
        <div className="flex flex-1 items-center gap-2.5 sm:text-left">
          <AppLogo size={36} className="rounded-[9px]" />
          <div className="flex-1 text-center sm:text-left">
            <p className="truncate text-[13px] font-medium text-muted">Select a conversation</p>
          </div>
        </div>
      )}

      <div className="ml-auto flex max-w-full shrink-0 flex-wrap items-center justify-end gap-0.5 sm:gap-1">
        {activeConversation?.type === "DIRECT" ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              isIconOnly
              isDisabled={callState !== "IDLE"}
              className="shrink-0"
              aria-label="Start voice call"
              onPress={() =>
                initiateCall({
                  conversationId: activeConversation.id,
                  callType: "AUDIO",
                  peer: activeConversation.peer,
                })
              }
            >
              <PhoneIcon className="size-4.5" strokeWidth={2} aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              isIconOnly
              isDisabled={callState !== "IDLE"}
              className="shrink-0"
              aria-label="Start video call"
              onPress={() =>
                initiateCall({
                  conversationId: activeConversation.id,
                  callType: "VIDEO",
                  peer: activeConversation.peer,
                })
              }
            >
              <VideoIcon className="size-4.5" strokeWidth={2} aria-hidden />
            </Button>
          </>
        ) : null}

        <Button
          variant="ghost"
          size="sm"
          isIconOnly
          className="shrink-0"
          aria-label="Call history"
          onPress={() => setHistoryOpen(true)}
        >
          <HistoryIcon className="size-4.5" strokeWidth={2} aria-hidden />
        </Button>

        <Button
          variant={isSearchOpen ? "secondary" : "ghost"}
          size="sm"
          isIconOnly
          className="shrink-0"
          aria-label="Search messages"
          aria-pressed={isSearchOpen}
          onPress={() => toggleSearchPanel()}
        >
          <SearchIcon className="size-4.5" strokeWidth={2} aria-hidden />
        </Button>

        {activeConversation?.type === "GROUP" ? (
          <Button
            variant={isGroupInfoOpen ? "secondary" : "ghost"}
            size="sm"
            isIconOnly
            className="shrink-0"
            aria-label="Group info"
            aria-pressed={isGroupInfoOpen}
            onPress={() => setGroupInfoOpen()}
          >
            <InfoIcon className="size-4.5" strokeWidth={2} aria-hidden />
          </Button>
        ) : null}

        {activeConversation ? (
          <Button
            variant={isPinsPanelOpen ? "secondary" : "ghost"}
            size="sm"
            isIconOnly
            className="relative shrink-0"
            aria-label="Pinned messages"
            aria-pressed={isPinsPanelOpen}
            onPress={() => togglePinsPanel()}
          >
            <PinIcon className="size-4.5" strokeWidth={2} aria-hidden />
            {pinnedMessages.length > 0 ? (
              <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-accent text-[10px] font-bold text-accent-foreground">
                {pinnedMessages.length}
              </span>
            ) : null}
          </Button>
        ) : null}

        <div className="hidden min-[400px]:contents">
          <WallpaperPicker />
          <ThemePresetPicker />
        </div>

        <ThemeToggle />

        <Button
          variant="ghost"
          size="sm"
          isIconOnly
          className="shrink-0"
          aria-pressed={isSoundEnabled}
          onPress={() => setSoundEnabled(!isSoundEnabled)}
        >
          {isSoundEnabled ? (
            <Volume2Icon className="size-5.5" strokeWidth={2} aria-hidden />
          ) : (
            <VolumeXIcon className="size-5.5" strokeWidth={2} aria-hidden />
          )}
        </Button>

        {activeConversation ? (
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            className="shrink-0"
            aria-label="Close chat"
            onPress={() => setActiveConversationId(null)}
          >
            <XIcon className="size-5.5" strokeWidth={2} aria-hidden />
          </Button>
        ) : null}
      </div>
    </header>
  );
}
