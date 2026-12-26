import { Route, Routes, Navigate } from "react-router-dom";
import { DashboardLayout } from "./components/layout/DashboardLayout";
import { RequireAdmin } from "./components/RequireAdmin";
import { EventTypesPage } from "./pages/EventTypesPage";
import { AvailabilityPage } from "./pages/AvailabilityPage";
import { BookingsPage } from "./pages/BookingsPage";
import { PublicBookingPage } from "./pages/PublicBookingPage";
import { BookingConfirmationPage } from "./pages/BookingConfirmationPage";
import { PublicProfilePage } from "./pages/PublicProfilePage";

export default function App() {
  return (
    <Routes>
      {/* Event Types: has its OWN topbar (title + search + New button) */}
      <Route
        path="/"
        element={
          <RequireAdmin>
          <DashboardLayout hideTopbar>
            <EventTypesPage />
          </DashboardLayout>
          </RequireAdmin>
        }
      />

      {/* Availability: has its OWN topbar (back, name, save) */}
      <Route
        path="/availability"
        element={
          <RequireAdmin>
          <DashboardLayout hideTopbar>
            <AvailabilityPage />
          </DashboardLayout>
          </RequireAdmin>
        }
      />

      {/* Bookings: has its OWN header + tabs bar */}
      <Route
        path="/bookings"
        element={
          <RequireAdmin>
          <DashboardLayout hideTopbar>
            <BookingsPage />
          </DashboardLayout>
          </RequireAdmin>
        }
      />

      <Route path="/book" element={<PublicProfilePage />} />
      <Route path="/book/:slug" element={<PublicBookingPage />} />
      <Route path="/booking/:uid" element={<BookingConfirmationPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}