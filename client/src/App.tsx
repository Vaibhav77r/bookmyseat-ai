import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { WsProvider } from './context/WsContext';
import { Navbar } from './components/Navbar';
import { AuthModal } from './components/AuthModal';
import { Footer } from './components/Footer';
import { HomePage } from './pages/HomePage';
import { EventDetailPage } from './pages/EventDetailPage';
import { ShowtimeBookingPage } from './pages/ShowtimeBookingPage';
import { MyBookingsPage } from './pages/MyBookingsPage';
import { VerifyTicketPage } from './pages/VerifyTicketPage';
import { OrganizerPage } from './pages/OrganizerPage';

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <WsProvider>
            <div className="min-h-screen flex flex-col bg-[#09090b] text-zinc-100">
              <Navbar />
              <main className="flex-1">
                <Routes>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/event/:idOrSlug" element={<EventDetailPage />} />
                  <Route path="/book/:showtimeId" element={<ShowtimeBookingPage />} />
                  <Route path="/bookings" element={<MyBookingsPage />} />
                  <Route path="/verify" element={<VerifyTicketPage />} />
                  <Route path="/organizer" element={<OrganizerPage />} />
                </Routes>
              </main>
              <Footer />
              <AuthModal />
            </div>
          </WsProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
