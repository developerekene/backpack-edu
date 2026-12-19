import { Navigate, useLocation } from "react-router-dom";
import { LunchGames } from "../components/LunchGames";
import { useAuth } from "../../store/AuthContext";
import { buildLoginRedirectUrl } from "../../lib/authRedirect";

const Lunch = () => {
  const { currentUser } = useAuth();
  const location = useLocation();

  if (!currentUser) {
    return (
      <Navigate
        to={buildLoginRedirectUrl(
          `${location.pathname}${location.search}${location.hash}`,
        )}
        replace
      />
    );
  }

  return (
    <div className="max-w-4xl mx-auto py-6 sm:py-10 animate-in fade-in slide-in-from-bottom-4">
      <LunchGames />
    </div>
  );
};

export default Lunch;
