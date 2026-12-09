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
import { useAuth } from "@clerk/react";
import PageLoader from "./components/PageLoader";
import { useAuthStore } from "./store/useAuthStore";
import { useMeetingStore } from "./store/useMeetingStore";
import { useEffect } from "react";

import { Toaster } from "react-hot-toast";

function App() {
  const { isSignedIn, isLoaded, getToken, sessionId } = useAuth();

  // option 1
  // const { checkAuth, isCheckingAuth, clearAuth } = useAuthStore();

  // option 2 - better for performance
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

  return (
    <ThemeProvider>
      <WallpaperProvider>
        <Routes>
          <Route path="/" element={isSignedIn ? <ChatPage /> : <Navigate to={"/auth"} replace />} />
          <Route
            path="/auth"
            element={!isSignedIn ? <AuthPage /> : <Navigate to={"/"} replace />}
          />
          <Route path="/invite/:token" element={<GroupInvitationPage />} />
          <Route
            path="/meetings"
            element={isSignedIn ? <MeetingsPage /> : <Navigate to={"/auth"} replace />}
          />
          <Route
            path="/meetings/:meetingId"
            element={isSignedIn ? <MeetingDetailsPage /> : <Navigate to={"/auth"} replace />}
          />
          <Route
            path="/meetings/:meetingId/room"
            element={isSignedIn ? <MeetingRoomPage /> : <Navigate to={"/auth"} replace />}
          />
          <Route
            path="/meetings/join/:meetingCode"
            element={isSignedIn ? <MeetingJoinPage /> : <Navigate to={"/auth"} replace />}
          />
          <Route path="/guest/join/:token" element={<MeetingGuestJoinPage />} />
          <Route
            path="/find-people"
            element={isSignedIn ? <UserSearchPage /> : <Navigate to={"/auth"} replace />}
          />
        </Routes>
        <Toaster />
      </WallpaperProvider>
    </ThemeProvider>
  );
}

export default App;
