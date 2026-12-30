import { BrowserRouter, Routes, Route, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import { supabase } from './supabaseClient';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/LoginPage';
import Onboarding from './pages/OnboardingPage';
import AuthCallback from './pages/AuthCallback';
import StudentDashboard from './pages/StudentDashboard';
import MPPDashboard from './pages/MPPDashboard';
import ClubDashboard from './pages/ClubDashboard';
import VenueCatalogue from './pages/VenueCatalogue';
import VenueDetails from './pages/VenueDetails';
import AvailabilityPlaceholder from './pages/AvailabilityPlaceholder';
import BookingRequestPlaceholder from './pages/BookingRequestPlaceholder';
import PrivacyPolicy from './pages/PrivacyPolicy';
import TermsOfUse from './pages/TermsOfUse';
import Contact from './pages/Contact';
import AdminLoginPage from './pages/AdminLoginPage';
import ClubRepLoginPage from './pages/ClubRepLoginPage';
import StudentFAQPage from './pages/StudentFAQ';
import ClubFAQPage from './pages/ClubFAQ';
import BookingConfirmationPage from './pages/BookingConfirmationPage';
import ClubBookingApproval from './pages/ClubBookingApproval';
import MPPPendingRequests from './pages/MPPPendingRequests';
import MPPCalendarPage from './pages/MPPCalendarPage';
import MPPAllBookingsPage from './pages/MPPAllBookingsPage';
import MPPReportAnalytics from './pages/MPPReportAnalytics';
import MPPReportView from './pages/MPPReportView';
import Notifications from './pages/NotificationPage';
import BookingHistory from './pages/BookingHistory';
import PaymentDetailsPage from './pages/PaymentDetailsPage';
import PaymentHistoryPage from './pages/MPPTransactionHistory';
import BookingDetailsPage from './pages/BookingDetailsPage';
import PublishEventPage from './pages/PublishEventPage';
import PublishedEventsListPage from './pages/PublishedEventsListPage';
import EditEventPage from './pages/EditEventPage';
import VenueManagementPage from './pages/VenueManagement';
import ManageVenuePage from './pages/ManageVenuePage';
import BrowseEventPage from './pages/BrowseEvent';
import EventDetails from './pages/EventDetails';

// Role-aware /faq redirect: students → /student-faq, club reps → /club-faq
function FAQRedirect() {
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        if (!cancelled) navigate('/login', { replace: true });
        return;
      }
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('profile_id', user.id)
        .maybeSingle();

      if (cancelled) return;
      const role = profile?.role;
      if (role === 'club_representative') navigate('/club-faq', { replace: true });
      else if (role === 'student') navigate('/student-faq', { replace: true });
      else navigate('/login', { replace: true });
    })();
    return () => { cancelled = true; };
  }, [navigate]);

  return (
    <div className="min-h-screen bg-[#F6F4F5] flex items-center justify-center">
      <div className="w-10 h-10 border-4 border-[#7A1F3D] border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* PUBLIC ROUTES */}
        <Route path="/" element={<Login />} />
        <Route path="/login" element={<Login />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<TermsOfUse />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/login/admin" element={<AdminLoginPage />} />
        <Route path="/login/club" element={<ClubRepLoginPage />} />

        {/* ONBOARDING (Any logged-in user) */}
        <Route element={<ProtectedRoute />}>
          <Route path="/onboarding" element={<Onboarding />} />
          <Route path="/faq" element={<FAQRedirect />} />
        </Route>

        {/* STUDENT AND CLUB REPRESENTATIVE VENUE BROWSING */}
        <Route element={<ProtectedRoute allowedRoles={['student', 'club_representative']} />}>
          <Route path="/venues" element={<VenueCatalogue />} />
          <Route path="/venues/:venueId" element={<VenueDetails />} />
          <Route path="/venues/:venueId/availability" element={<AvailabilityPlaceholder />} />

          <Route path="/booking-request" element={<BookingRequestPlaceholder />} />
          <Route path="/booking-request/approval" element={<ClubBookingApproval />} />
          <Route path="/booking-request/success" element={<BookingConfirmationPage />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/booking-history" element={<BookingHistory />} />
          <Route path="/booking/:bookingId/payment" element={<PaymentDetailsPage />} />
          <Route path="/booking/:bookingId" element={<BookingDetailsPage />} />
        </Route>

        {/* STUDENT ROUTES ONLY */}
        <Route element={<ProtectedRoute allowedRoles={['student']} />}>
          <Route path="/student-dashboard" element={<StudentDashboard />} />
          <Route path="/student-faq" element={<StudentFAQPage />} />
          <Route path="/browse-event" element={<BrowseEventPage />} />
          <Route path="/browse-event/:eventId" element={<EventDetails />} />
        </Route>

        {/* CLUB REPRESENTATIVE ROUTES ONLY */}
        <Route element={<ProtectedRoute allowedRoles={['club_representative']} />}>
          <Route path="/club-dashboard" element={<ClubDashboard />} />
          <Route path="/club-faq" element={<ClubFAQPage />} />
          <Route path="/club/events" element={<PublishedEventsListPage />} />
          <Route path="/club/events/new" element={<PublishEventPage />} />
          <Route path="/club/events/:eventId/edit" element={<PublishEventPage />} />
          <Route path="/events/:eventId" element={<EditEventPage />} />
        </Route>

        {/* MPP ADMIN ROUTES ONLY */}
        <Route element={<ProtectedRoute allowedRoles={['mpp_admin']} />}>
          <Route path="/mpp-dashboard" element={<MPPDashboard />} />
          <Route path="/mpp-dashboard/requests" element={<MPPPendingRequests />} />
          <Route path="/mpp-dashboard/calendar" element={<MPPCalendarPage />} />
          <Route path="/mpp-dashboard/bookings" element={<MPPAllBookingsPage />} />
          <Route path="/mpp-dashboard/transaction-history" element={<PaymentHistoryPage />} />
          <Route path="/mpp-dashboard/venue-management" element={<VenueManagementPage />} />
          <Route path="/mpp-dashboard/venue-management/:venueId" element={<ManageVenuePage />} />
          <Route path="/mpp-dashboard/reports" element={<MPPReportAnalytics />} />
          <Route path="/mpp-dashboard/reports/view" element={<MPPReportView />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;