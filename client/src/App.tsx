import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { Logo } from './components/Logo';
import { Layout } from './components/Layout';
import { AuthPage } from './pages/AuthPage';
import { BirthdaysPage } from './pages/BirthdaysPage';
import { WishesPage } from './pages/WishesPage';
import { LoansPage } from './pages/LoansPage';
import { SchoolPage } from './pages/SchoolPage';
import { MusicPage } from './pages/MusicPage';
import { MusicPlayPage } from './pages/MusicPlayPage';
import { MusicCoversPage } from './pages/MusicCoversPage';
import { MusicBoxSetupPage } from './pages/MusicBoxSetupPage';
import { SleepLightSetupPage } from './pages/SleepLightSetupPage';
import { WallSensorSetupPage } from './pages/WallSensorSetupPage';
import { SleepLightPage } from './pages/SleepLightPage';
import { BoardPage } from './pages/BoardPage';
import { CalendarPage } from './pages/CalendarPage';
import { ChoresPage } from './pages/ChoresPage';
import { PointsPage } from './pages/PointsPage';
import { FinancePage } from './pages/FinancePage';
import { CarsPage } from './pages/CarsPage';
import { ExercisesPage } from './pages/ExercisesPage';
import { SmartHomePage } from './pages/SmartHomePage';
import { LocatePage } from './pages/LocatePage';
import { GamesPage } from './pages/GamesPage';
import { BoardGamePage } from './pages/BoardGamePage';
import { MemoryPage } from './pages/MemoryPage';
import { WordGamePage } from './pages/WordGamePage';
import { KniffelPage } from './pages/KniffelPage';
import { BattleshipPage } from './pages/BattleshipPage';
import { ComplaintsPage } from './pages/ComplaintsPage';
import { ContactsPage } from './pages/ContactsPage';
import { DashboardPage } from './pages/DashboardPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { HabitCheckinPage } from './pages/HabitCheckinPage';
import { HabitsPage } from './pages/HabitsPage';
import { ListsPage } from './pages/ListsPage';
import { NewsPage } from './pages/NewsPage';
import { MealsPage } from './pages/MealsPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { RecipesPage } from './pages/RecipesPage';
import { RequestsPage } from './pages/RequestsPage';
import { SettingsPage } from './pages/SettingsPage';
import { TasksPage } from './pages/TasksPage';
import { useSession } from './session';

export function App() {
  const { status, user, family, retry, signOut } = useSession();

  if (status === 'loading' || (user && user.families.length > 0 && !family)) {
    return <div className="splash"><Logo size={56} /></div>;
  }
  if (status === 'offline') {
    return (
      <div className="auth">
        <div className="auth-card card">
          <Logo size={56} />
          <h1>Keine Verbindung</h1>
          <p className="muted">Der FamilyConnect-Server ist gerade nicht erreichbar. Prüfe deine Internetverbindung.</p>
          <button className="button primary" onClick={() => void retry()}>Erneut versuchen</button>
          <button className="link-button" onClick={() => void signOut()}>Abmelden / Server ändern</button>
        </div>
      </div>
    );
  }
  if (!user) return <AuthPage />;
  if (!family) return <OnboardingPage />;

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<DashboardPage />} />
          <Route path="kalender" element={<CalendarPage />} />
          <Route path="listen" element={<ListsPage />} />
          <Route path="listen/:listId" element={<ListsPage />} />
          <Route path="aufgaben" element={<TasksPage />} />
          <Route path="pinnwand" element={<BoardPage />} />
          <Route path="essen" element={<MealsPage />} />
          <Route path="rezepte" element={<RecipesPage />} />
          <Route path="rezepte/:recipeId" element={<RecipesPage />} />
          <Route path="kontakte" element={<ContactsPage />} />
          <Route path="geburtstage" element={<BirthdaysPage />} />
          <Route path="wuensche" element={<WishesPage />} />
          <Route path="ausgeliehen" element={<LoansPage />} />
          <Route path="schule" element={<SchoolPage />} />
          <Route path="musik" element={<MusicPage />} />
          <Route path="musik/spielen/:token" element={<MusicPlayPage />} />
          <Route path="musik/cover" element={<MusicCoversPage />} />
          <Route path="musik/box/:id" element={<MusicBoxSetupPage />} />
          <Route path="schlaflicht" element={<SleepLightPage />} />
          <Route path="schlaflicht/einrichten" element={<SleepLightSetupPage />} />
          <Route path="schlaflicht/:id/einrichten" element={<SleepLightSetupPage />} />
          <Route path="wandsensor/einrichten" element={<WallSensorSetupPage />} />
          <Route path="wandsensor/:id/einrichten" element={<WallSensorSetupPage />} />
          <Route path="gewohnheiten" element={<HabitsPage />} />
          <Route path="dienste" element={<ChoresPage />} />
          <Route path="punkte" element={<PointsPage />} />
          <Route path="finanzen" element={<FinancePage />} />
          <Route path="uebungen" element={<ExercisesPage />} />
          <Route path="uebungen/:id" element={<ExercisesPage />} />
          <Route path="autos" element={<CarsPage />} />
          <Route path="autos/:id" element={<CarsPage />} />
          <Route path="smarthome" element={<SmartHomePage />} />
          <Route path="spiele" element={<GamesPage />} />
          <Route path="spiele/memory" element={<MemoryPage />} />
          <Route path="spiele/woerter" element={<WordGamePage />} />
          <Route path="spiele/kniffel" element={<KniffelPage />} />
          <Route path="spiele/kniffel/:matchId" element={<KniffelPage />} />
          <Route path="spiele/battleship" element={<BattleshipPage />} />
          <Route path="spiele/battleship/:matchId" element={<BattleshipPage />} />
          <Route path="spiele/:game" element={<BoardGamePage />} />
          <Route path="spiele/:game/:matchId" element={<BoardGamePage />} />
          <Route path="standort/:id" element={<LocatePage />} />
          <Route path="feedback" element={<FeedbackPage />} />
          <Route path="beschwerden" element={<ComplaintsPage />} />
          <Route path="anfragen" element={<RequestsPage />} />
          <Route path="neuigkeiten" element={<NewsPage />} />
          <Route path="h/:token" element={<HabitCheckinPage />} />
          <Route path="einstellungen" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
