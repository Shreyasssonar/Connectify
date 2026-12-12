import { WallpaperProvider } from "./context/WallpaperContext";
import { ThemeProvider } from "./context/ThemeContext";
import { Navigate, Route, Routes } from "react-router";
import ChatPage from "./pages/ChatPage";
import AuthPage from "./pages/AuthPage";
import GroupInvitationPage from "./pages/GroupInvitationPage";
import MeetingsPage from "./pages/MeetingsPage";
import MeetingDetailsPage from "./pages/MeetingDetailsPage";
import MeetingJoinPage from "./pages/MeetingJoinPage";
import MeetingGuestJoinPage from "./pages/MeetingGuestJoinPage";
import MeetingRoomPage from "./pages/MeetingRoomPage";
import UserSearchPage from "./pages/UserSearchPage";
import ContactsPage from "./pages/ContactsPage";
import CallsPage from "./pages/CallsPage";
import NotificationsPage from "./pages/NotificationsPage";
import SavedMessagesPage from "./pages/SavedMessagesPage";
import MediaFilesPage from "./pages/MediaFilesPage";
import ProfilePage from "./pages/ProfilePage";
import SettingsPage from "./pages/SettingsPage";
import { useAuth } from "@clerk/react";
import PageLoader from "./components/PageLoader";
import { useAuthStore } from "./store/useAuthStore";
import { useMeetingStore } from "./store/useMeetingStore";
import { useEffect } from "react";

import { Toaster } from "react-hot-toast";

function App() {
  const { isSignedIn, isLoaded, getToken, sessionId } = useAuth();

  const clearAuth = useAuthStore((state) => state.clearAuth);
  const checkAuth = useAuthStore((state) => state.checkAuth);
  const isCheckingAuth = useAuthStore((state) => state.isCheckingAuth);
  const socket = useAuthStore((state) => state.socket);
  const subscribeToMeetingEvents = useMeetingStore((state) => state.subscribeToMeetingEvents);
  const unsubscribeFromMeetingEvents = useMeetingStore(
    (state) => state.unsubscribeFromMeetingEvents,
  );

  useEffect(() => {
    if (!isLoaded) return;

    if (isSignedIn) checkAuth(getToken, sessionId);
    else clearAuth();
  }, [checkAuth, clearAuth, getToken, isLoaded, isSignedIn, sessionId]);

  useEffect(() => {
    if (!isSignedIn || !socket) return;
    subscribeToMeetingEvents();
    return () => unsubscribeFromMeetingEvents();
  }, [isSignedIn, socket, subscribeToMeetingEvents, unsubscribeFromMeetingEvents]);

  if (!isLoaded || (isSignedIn && isCheckingAuth)) return <PageLoader />;

  const guard = (element) => (isSignedIn ? element : <Navigate to="/auth" replace />);

  return (
    <ThemeProvider>
      <WallpaperProvider>
        <Routes>
          <Route path="/" element={guard(<ChatPage />)} />
          <Route path="/groups" element={guard(<ChatPage initialFilter="groups" />)} />
          <Route path="/contacts" element={guard(<ContactsPage />)} />
          <Route path="/calls" element={guard(<CallsPage />)} />
          <Route path="/notifications" element={guard(<NotificationsPage />)} />
          <Route path="/saved" element={guard(<SavedMessagesPage />)} />
          <Route path="/media" element={guard(<MediaFilesPage />)} />
          <Route path="/profile" element={guard(<ProfilePage />)} />
          <Route path="/settings" element={guard(<SettingsPage />)} />
          <Route
            path="/auth"
            element={!isSignedIn ? <AuthPage /> : <Navigate to="/" replace />}
          />
          <Route path="/invite/:token" element={<GroupInvitationPage />} />
          <Route path="/meetings" element={guard(<MeetingsPage />)} />
          <Route path="/meetings/:meetingId" element={guard(<MeetingDetailsPage />)} />
          <Route path="/meetings/:meetingId/room" element={guard(<MeetingRoomPage />)} />
          <Route path="/meetings/join/:meetingCode" element={guard(<MeetingJoinPage />)} />
          <Route path="/guest/join/:token" element={<MeetingGuestJoinPage />} />
          <Route path="/find-people" element={guard(<UserSearchPage />)} />
        </Routes>
        <Toaster />
      </WallpaperProvider>
    </ThemeProvider>
  );
}

export default App;
