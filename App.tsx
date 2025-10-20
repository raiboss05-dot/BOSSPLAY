
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type { User, Tournament, Participant, Transaction, Deposit, Withdrawal, Setting, ChatMessage } from './types';
import { GoogleGenAI } from "@google/genai";

// AI Initialization
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });

// --- CRYPTOGRAPHY UTILS for E2EE ---
const cryptoUtils = {
  // Convert ArrayBuffer to Base64 string
  ab_to_b64: (ab: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(ab))),
  // Convert Base64 string to ArrayBuffer
  b64_to_ab: (b64: string) => {
    const binary_string = window.atob(b64);
    const len = binary_string.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binary_string.charCodeAt(i);
    }
    return bytes.buffer;
  },
  generateKeys: async () => {
    const keyPair = await window.crypto.subtle.generateKey(
      {
        name: "RSA-OAEP",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-256",
      },
      true,
      ["encrypt", "decrypt"]
    );
    const publicKey = await window.crypto.subtle.exportKey("jwk", keyPair.publicKey);
    const privateKey = await window.crypto.subtle.exportKey("jwk", keyPair.privateKey);
    return { publicKey, privateKey };
  },
  encryptMessage: async (text: string, publicKeyJwk: JsonWebKey) => {
    const publicKey = await window.crypto.subtle.importKey(
        "jwk",
        publicKeyJwk,
        { name: "RSA-OAEP", hash: "SHA-256" },
        true,
        ["encrypt"]
    );
    const encoded = new TextEncoder().encode(text);
    const ciphertext = await window.crypto.subtle.encrypt(
      { name: "RSA-OAEP" },
      publicKey,
      encoded
    );
    return cryptoUtils.ab_to_b64(ciphertext);
  },
  decryptMessage: async (ciphertextB64: string, privateKeyJwk: JsonWebKey) => {
    try {
        const privateKey = await window.crypto.subtle.importKey(
            "jwk",
            privateKeyJwk,
            { name: "RSA-OAEP", hash: "SHA-256" },
            true,
            ["decrypt"]
        );
        const ciphertext = cryptoUtils.b64_to_ab(ciphertextB64);
        const decrypted = await window.crypto.subtle.decrypt(
            { name: "RSA-OAEP" },
            privateKey,
            ciphertext
        );
        return new TextDecoder().decode(decrypted);
    } catch (e) {
        console.error("Decryption failed", e);
        return "Failed to decrypt message.";
    }
  },
};

// MOCK DATA - Simulating a database
const initialUsers: User[] = [];

const initialAdmin = { id: 1, username: 'admin', password_hash: 'admin123' };

const initialTournaments: Tournament[] = [];

const initialParticipants: Participant[] = [];

const initialTransactions: Transaction[] = [];

const initialDeposits: Deposit[] = [];

const initialWithdrawals: Withdrawal[] = [];

const initialSettings: Setting[] = [
    { setting_key: 'upi_id', setting_value: 'admin-upi@bank' },
    { setting_key: 'qr_code_url', setting_value: 'https://api.qrserver.com/v1/create-qr-code/?size=256x256&data=upi://pay?pa=admin-upi@bank' },
    { setting_key: 'admin_email', setting_value: 'support@adeptplay.com' },
    { setting_key: 'admin_phone', setting_value: '+91 12345 67890' }
];

const initialChatMessages: ChatMessage[] = [];

// UTILITY FUNCTIONS
const formatCurrency = (amount: number) => `₹${amount.toFixed(2)}`;
const formatDate = (dateString: string) => new Date(dateString).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });


// --- MAIN APP COMPONENT ---
export default function App() {
  // State Management
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [page, setPage] = useState('login');
  const [adminPage, setAdminPage] = useState('dashboard');
  const [selectedTournamentId, setSelectedTournamentId] = useState<number | null>(null);
  const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  
  // Mock Database State
  const [users, setUsers] = useState<User[]>(initialUsers);
  const [tournaments, setTournaments] = useState<Tournament[]>(initialTournaments);
  const [participants, setParticipants] = useState<Participant[]>(initialParticipants);
  const [transactions, setTransactions] = useState<Transaction[]>(initialTransactions);
  const [deposits, setDeposits] = useState<Deposit[]>(initialDeposits);
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>(initialWithdrawals);
  const [settings, setSettings] = useState<Setting[]>(initialSettings);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(initialChatMessages);
  const [typingStatus, setTypingStatus] = useState<Record<string, boolean>>({});
  const [aiActiveForUser, setAiActiveForUser] = useState<Record<number, boolean>>({});

  // E2EE Admin Keys
  const [adminKeys, setAdminKeys] = useState<{publicKey: JsonWebKey, privateKey: JsonWebKey} | null>(null);
  
  useEffect(() => {
    // Generate admin keys on app load
    cryptoUtils.generateKeys().then(setAdminKeys);
  }, []);

  // Disable gestures
  useEffect(() => {
    const preventDefault = (e: Event) => e.preventDefault();
    document.addEventListener('contextmenu', preventDefault);
    document.body.classList.add('no-zoom');

    return () => {
      document.removeEventListener('contextmenu', preventDefault);
    };
  }, []);

  // Notification handler
  const showNotification = (message: string, type: 'success' | 'error', duration = 3000) => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), duration);
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setIsAdmin(false);
    setPage('login');
  };

  const selectedTournament = useMemo(() => tournaments.find(t => t.id === selectedTournamentId), [tournaments, selectedTournamentId]);

  const renderContent = () => {
    if (isAdmin) {
      // Admin Panel
      switch (adminPage) {
          case 'dashboard': return <AdminDashboardPage setAdminPage={setAdminPage} users={users} tournaments={tournaments} deposits={deposits} withdrawals={withdrawals}/>;
          case 'create_tournament': return <AdminCreateTournamentPage setAdminPage={setAdminPage} setTournaments={setTournaments} showNotification={showNotification} />;
          case 'tournaments': return <AdminTournamentsPage tournaments={tournaments} setAdminPage={setAdminPage} setSelectedTournamentId={setSelectedTournamentId} />;
          case 'manage_tournament': return <AdminManageTournamentPage key={selectedTournamentId} tournament={selectedTournament!} setTournaments={setTournaments} users={users} setUsers={setUsers} participants={participants} setTransactions={setTransactions} showNotification={showNotification} setAdminPage={setAdminPage} />;
          case 'settings': return <AdminSettingsPage settings={settings} setSettings={setSettings} showNotification={showNotification} />;
          case 'users': return <AdminUsersPage users={users} setUsers={setUsers} setParticipants={setParticipants} setTransactions={setTransactions} setDeposits={setDeposits} setWithdrawals={setWithdrawals} setChatMessages={setChatMessages} showNotification={showNotification} />;
          case 'deposits': return <AdminDepositRequestsPage users={users} deposits={deposits} setDeposits={setDeposits} setUsers={setUsers} setTransactions={setTransactions} showNotification={showNotification} />;
          case 'withdrawals': return <AdminWithdrawalRequestsPage users={users} withdrawals={withdrawals} setWithdrawals={setWithdrawals} setUsers={setUsers} setTransactions={setTransactions} showNotification={showNotification}/>;
          case 'chats': return <AdminChatsPage users={users} chatMessages={chatMessages} setChatMessages={setChatMessages} typingStatus={typingStatus} setTypingStatus={setTypingStatus} aiActiveForUser={aiActiveForUser} setAiActiveForUser={setAiActiveForUser} adminKeys={adminKeys} />;
          default: return <AdminDashboardPage setAdminPage={setAdminPage} users={users} tournaments={tournaments} deposits={deposits} withdrawals={withdrawals} />;
      }
    } else if (currentUser) {
      // User Panel
      switch (page) {
        case 'home': return <HomePage tournaments={tournaments} currentUser={currentUser} setUsers={setUsers} setParticipants={setParticipants} showNotification={showNotification} setTransactions={setTransactions} setPage={setPage} />;
        case 'my_tournaments': return <MyTournamentsPage tournaments={tournaments} participants={participants} currentUser={currentUser} />;
        case 'wallet': return <WalletPage currentUser={currentUser} transactions={transactions} settings={settings} setDeposits={setDeposits} setWithdrawals={setWithdrawals} showNotification={showNotification} />;
        case 'profile': return <ProfilePage currentUser={currentUser} setCurrentUser={setCurrentUser} setUsers={setUsers} handleLogout={handleLogout} showNotification={showNotification} settings={settings} />;
        case 'chat': return <ChatPage currentUser={currentUser} chatMessages={chatMessages} setChatMessages={setChatMessages} typingStatus={typingStatus} setTypingStatus={setTypingStatus} aiActiveForUser={aiActiveForUser} adminPublicKey={adminKeys?.publicKey}/>;
        default: return <HomePage tournaments={tournaments} currentUser={currentUser} setUsers={setUsers} setParticipants={setParticipants} showNotification={showNotification} setTransactions={setTransactions} setPage={setPage} />;
      }
    } else {
      // Login/Auth
      switch(page){
        case 'admin_login': return <AdminLoginPage setIsAdmin={setIsAdmin} showNotification={showNotification} />;
        default: return <LoginPage users={users} setUsers={setUsers} setCurrentUser={setCurrentUser} setPage={setPage} showNotification={showNotification} />;
      }
    }
  };

  return (
    <div className="max-w-md md:max-w-3xl lg:max-w-5xl mx-auto bg-gray-900 min-h-screen font-sans flex flex-col no-zoom">
      {notification && <NotificationBanner message={notification.message} type={notification.type} />}
      {(currentUser && !isAdmin) && <Header user={currentUser} />}
      {isAdmin && <AdminHeader />}
      
      <main className="flex-grow p-4 pb-24">
        {renderContent()}
      </main>
      
      {(currentUser && !isAdmin) && <BottomNav page={page} setPage={setPage} />}
      {isAdmin && <AdminBottomNav page={adminPage} setPage={setAdminPage} chatMessages={chatMessages} />}
    </div>
  );
}

// --- SHARED COMPONENTS ---
const NotificationBanner: React.FC<{ message: string; type: 'success' | 'error' }> = ({ message, type }) => {
  const bgColor = type === 'success' ? 'bg-green-500' : 'bg-red-500';
  return (
    <div className={`fixed top-0 left-0 right-0 p-3 text-white text-center z-50 ${bgColor} max-w-md md:max-w-3xl lg:max-w-5xl mx-auto text-sm`}>
      {message}
    </div>
  );
};

const Modal: React.FC<{ isOpen: boolean; onClose: () => void; title: string; children: React.ReactNode; contentClassName?: string }> = ({ isOpen, onClose, title, children, contentClassName }) => {
    if (!isOpen) return null;
    return (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
            <div className="bg-gray-800 rounded-lg shadow-xl w-full max-w-sm border border-gray-700 flex flex-col" style={{maxHeight: '90vh'}}>
                <div className="flex-shrink-0 flex justify-between items-center p-4 border-b border-gray-700">
                    <h3 className="text-lg font-bold text-sky-400">{title}</h3>
                    <button onClick={onClose} className="text-gray-400 hover:text-white">
                        <i className="fas fa-times"></i>
                    </button>
                </div>
                <div className={`overflow-y-auto ${contentClassName ?? 'p-4'}`}>
                    {children}
                </div>
            </div>
        </div>
    );
};

// --- USER COMPONENTS ---
const Header: React.FC<{ user: User }> = ({ user }) => (
  <header className="bg-gray-800 p-4 flex justify-between items-center sticky top-0 z-10 shadow-lg border-b border-gray-700">
    <h1 className="text-xl font-bold text-sky-400">BOSSPLAY</h1>
    <div className="bg-gray-700 px-3 py-1 rounded-full text-sm font-semibold border border-gray-600">
      <i className="fas fa-wallet text-sky-400 mr-2"></i>
      {formatCurrency(user.wallet_balance)}
    </div>
  </header>
);

const BottomNav: React.FC<{ page: string; setPage: (page: string) => void }> = ({ page, setPage }) => {
  const navItems = [
    { name: 'home', icon: 'fa-house-chimney', label: 'Home' },
    { name: 'my_tournaments', icon: 'fa-gamepad', label: 'My Games' },
    { name: 'wallet', icon: 'fa-wallet', label: 'Wallet' },
    { name: 'chat', icon: 'fa-headset', label: 'Support' },
    { name: 'profile', icon: 'fa-user-circle', label: 'Profile' },
  ];
  return (
    <nav className="fixed bottom-0 left-0 right-0 bg-gray-800 max-w-md md:max-w-3xl lg:max-w-5xl mx-auto flex justify-around p-2 border-t border-gray-700">
      {navItems.map(item => (
        <button key={item.name} onClick={() => setPage(item.name)} className={`flex flex-col items-center w-1/5 text-xs transition-colors duration-200 ${page === item.name ? 'text-sky-400' : 'text-gray-400 hover:text-sky-300'}`}>
          <i className={`fas ${item.icon} text-lg mb-1`}></i>
          {item.label}
        </button>
      ))}
    </nav>
  );
};

// --- USER PAGES ---

const LoginPage: React.FC<{ users: User[]; setUsers: React.Dispatch<React.SetStateAction<User[]>>; setCurrentUser: (user: User) => void; setPage: (page: string) => void; showNotification: (message: string, type: 'success' | 'error') => void; }> = ({ users, setUsers, setCurrentUser, setPage, showNotification }) => {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const isFirstUser = users.length === 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isFirstUser) {
        // Sign Up Logic
        if (users.some(u => u.username === username)) {
            showNotification('Username already exists.', 'error');
            return;
        }
        // Generate E2EE keys for the new user
        const { publicKey, privateKey } = await cryptoUtils.generateKeys();
        
        const newUser: User = { 
            id: Date.now(), 
            username, 
            email, 
            password_hash: password, 
            wallet_balance: 0, 
            status: 'active',
            publicKey,
            privateKey,
        };
        setUsers(prev => [...prev, newUser]);
        showNotification('Account created! Please log in.', 'success');
        setUsername('');
        setEmail('');
        setPassword('');
    } else {
        // Login Logic
        const user = users.find(u => u.username === username && u.password_hash === password);
        if (user) {
            if (user.status === 'blocked') {
                showNotification('Your account has been blocked by an admin.', 'error');
                return;
            }
            setCurrentUser(user);
            showNotification('Login successful!', 'success');
        } else {
            showNotification('Invalid username or password.', 'error');
        }
    }
  };

  return (
    <div className="flex flex-col items-center justify-center h-full">
        <h1 className="text-4xl font-bold text-sky-400 mb-8">BOSSPLAY</h1>
        <div className="w-full bg-gray-800 p-6 rounded-lg shadow-lg">
            <h2 className="text-2xl text-center font-bold text-white mb-6 pb-4 border-b border-gray-700">
                {isFirstUser ? 'Create Your Account' : 'Welcome Back'}
            </h2>
            <form onSubmit={handleSubmit} className="space-y-4">
                <input type="text" placeholder="Username" value={username} onChange={e => setUsername(e.target.value)} required className="w-full bg-gray-700 p-3 rounded text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-sky-400" />
                {isFirstUser && <input type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required className="w-full bg-gray-700 p-3 rounded text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-sky-400" />}
                <input type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} required className="w-full bg-gray-700 p-3 rounded text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-sky-400" />
                <button type="submit" className="w-full bg-sky-500 hover:bg-sky-600 text-white font-bold py-3 rounded transition-colors">{isFirstUser ? 'Sign Up' : 'Login'}</button>
            </form>
            <div className="text-center mt-4">
                 <button onClick={() => setPage('admin_login')} className="text-xs text-gray-400 hover:text-sky-400">Admin Login</button>
            </div>
        </div>
    </div>
  );
};

const TournamentCard: React.FC<{ tournament: Tournament; onJoin: (t: Tournament) => void; }> = ({ tournament, onJoin }) => {
    const [isRulesModalOpen, setRulesModalOpen] = useState(false);

    return (
        <div className="bg-gray-800 rounded-lg shadow-lg p-4 border border-gray-700/50">
            <div className="flex justify-between items-start">
                <div>
                    <h3 className="font-bold text-lg text-white">{tournament.title}</h3>
                    <p className="text-sm text-gray-400">{tournament.game_name}</p>
                </div>
                <div className="text-right flex-shrink-0 ml-2">
                    <p className="text-sm text-gray-400">Prize Pool</p>
                    <p className="font-bold text-sky-400 text-lg">{formatCurrency(tournament.prize_pool)}</p>
                </div>
            </div>
            <div className="flex justify-between items-center mt-4 text-sm">
                <div>
                    <p className="text-gray-400"><i className="fas fa-clock mr-1 text-sky-400/70"></i> {formatDate(tournament.match_time)}</p>
                </div>
                <div>
                    <p className="text-gray-400">Entry: <span className="font-semibold text-white">{formatCurrency(tournament.entry_fee)}</span></p>
                </div>
            </div>
            <div className="flex gap-2 mt-4">
                 <button onClick={() => setRulesModalOpen(true)} className="w-1/3 bg-gray-700 text-white font-bold py-2 rounded-lg hover:bg-gray-600 transition">
                    <i className="fas fa-scroll mr-1"></i> Rules
                </button>
                <button onClick={() => onJoin(tournament)} className="w-2/3 bg-sky-500 text-white font-bold py-2 rounded-lg hover:bg-sky-600 transition">
                    Join Now
                </button>
            </div>
             <Modal isOpen={isRulesModalOpen} onClose={() => setRulesModalOpen(false)} title={`${tournament.title} - Rules`}>
                {tournament.rules ? (
                    <div className="text-gray-300 whitespace-pre-wrap bg-gray-900/50 p-3 rounded-md">
                        {tournament.rules}
                    </div>
                ) : (
                    <p className="text-gray-400">No rules have been set for this tournament.</p>
                )}
             </Modal>
        </div>
    );
};


const HomePage: React.FC<{ 
    tournaments: Tournament[]; 
    currentUser: User; 
    setUsers: React.Dispatch<React.SetStateAction<User[]>>; 
    setParticipants: React.Dispatch<React.SetStateAction<Participant[]>>; 
    showNotification: (message: string, type: 'success' | 'error') => void; 
    setTransactions: React.Dispatch<React.SetStateAction<Transaction[]>>;
    setPage: (page: string) => void;
}> = ({ tournaments, currentUser, setUsers, setParticipants, showNotification, setTransactions, setPage }) => {
    
    const handleJoin = (tournament: Tournament) => {
        if (currentUser.wallet_balance < tournament.entry_fee) {
            showNotification('Insufficient balance.', 'error');
            return;
        }

        // Deduct fee and update user state
        const newBalance = currentUser.wallet_balance - tournament.entry_fee;
        setUsers(prevUsers => prevUsers.map(u => u.id === currentUser.id ? { ...u, wallet_balance: newBalance } : u));
        
        // Add participant record
        setParticipants(prev => [...prev, { id: Date.now(), user_id: currentUser.id, tournament_id: tournament.id }]);
        
        // Add transaction record
        setTransactions(prev => [...prev, {id: Date.now(), user_id: currentUser.id, amount: tournament.entry_fee, type: 'debit', description: `Joined ${tournament.title}`, created_at: new Date().toISOString() }]);

        showNotification(`Successfully joined ${tournament.title}!`, 'success');
    };
    
    const upcomingTournaments = tournaments.filter(t => t.status === 'Upcoming');

    return (
    <div>
        <div className="bg-gray-800 rounded-lg p-4 mb-6 shadow-lg border border-gray-700/50">
            <div className="flex justify-between items-center">
                <div>
                    <p className="text-gray-400 text-sm">Wallet Balance</p>
                    <p className="text-2xl font-bold text-sky-400">{formatCurrency(currentUser.wallet_balance)}</p>
                </div>
                <button onClick={() => setPage('wallet')} className="bg-sky-500 text-white font-bold py-2 px-4 rounded-lg hover:bg-sky-600 transition text-sm">
                    <i className="fas fa-plus mr-2"></i>Add Money
                </button>
            </div>
        </div>

        <h2 className="text-2xl font-bold mb-4 text-sky-400">Upcoming Tournaments</h2>
        {upcomingTournaments.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {upcomingTournaments.map(t => (
                    <TournamentCard key={t.id} tournament={t} onJoin={handleJoin} />
                ))}
            </div>
        ) : (
            <div className="text-center text-gray-500 py-12">
                <i className="fas fa-trophy text-4xl mb-4"></i>
                <p>No upcoming tournaments right now.</p>
                <p>Please check back later!</p>
            </div>
        )}
    </div>
    );
};


const MyTournamentsPage: React.FC<{ tournaments: Tournament[]; participants: Participant[]; currentUser: User; }> = ({ tournaments, participants, currentUser }) => {
    const [activeTab, setActiveTab] = useState<'upcoming' | 'completed'>('upcoming');

    const userParticipantIds = useMemo(() => 
        participants.filter(p => p.user_id === currentUser.id).map(p => p.tournament_id),
        [participants, currentUser]
    );

    const myTournaments = useMemo(() =>
        tournaments.filter(t => userParticipantIds.includes(t.id)),
        [tournaments, userParticipantIds]
    );

    const upcoming = myTournaments.filter(t => t.status === 'Upcoming' || t.status === 'Live');
    const completed = myTournaments.filter(t => t.status === 'Completed');

    const renderList = (list: Tournament[]) => {
        if (list.length === 0) {
            return <p className="text-gray-500 text-center mt-8">No tournaments here.</p>;
        }
        return (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {list.map(t => {
                    const myResult = t.winners?.find(w => w.user_id === currentUser.id);
                    return (
                        <div key={t.id} className="bg-gray-800 rounded-lg p-4">
                            <div className="flex justify-between items-start">
                                <div>
                                    <h3 className="font-bold text-lg">{t.title}</h3>
                                    <p className="text-sm text-gray-400">{t.game_name}</p>
                                </div>
                                <div className={`text-sm font-semibold px-2 py-1 rounded-full ${t.status === 'Live' ? 'bg-red-500 text-white' : t.status === 'Completed' ? 'bg-gray-600 text-gray-300' : 'bg-green-500 text-white'}`}>
                                    {t.status}
                                </div>
                            </div>
                            {t.status === 'Live' && t.room_id && (
                                <div className="mt-3 bg-gray-700 p-2 rounded">
                                    <p className="text-sm text-gray-300">Room ID: <span className="font-mono text-sky-400">{t.room_id}</span></p>
                                    <p className="text-sm text-gray-300">Password: <span className="font-mono text-sky-400">{t.room_password}</span></p>
                                </div>
                            )}
                            {t.status === 'Completed' && (
                                <div className="mt-3">
                                    <p className={`font-semibold ${myResult ? 'text-green-400' : 'text-gray-400'}`}>
                                        Result: {myResult ? `Rank #${myResult.rank} (+${formatCurrency(myResult.prize_amount)})` : 'Participated'}
                                    </p>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        );
    };

    return (
        <div>
            <div className="flex border-b border-gray-700 mb-4">
                <button onClick={() => setActiveTab('upcoming')} className={`flex-1 py-2 text-center font-semibold ${activeTab === 'upcoming' ? 'text-sky-400 border-b-2 border-sky-400' : 'text-gray-400'}`}>Upcoming/Live</button>
                <button onClick={() => setActiveTab('completed')} className={`flex-1 py-2 text-center font-semibold ${activeTab === 'completed' ? 'text-sky-400 border-b-2 border-sky-400' : 'text-gray-400'}`}>Completed</button>
            </div>
            {activeTab === 'upcoming' ? renderList(upcoming) : renderList(completed)}
        </div>
    );
};


const WalletPage: React.FC<{ currentUser: User; transactions: Transaction[]; settings: Setting[]; setDeposits: React.Dispatch<React.SetStateAction<Deposit[]>>; setWithdrawals: React.Dispatch<React.SetStateAction<Withdrawal[]>>; showNotification: (message: string, type: 'success' | 'error') => void; }> = ({ currentUser, transactions, settings, setDeposits, setWithdrawals, showNotification }) => {
    const [isDepositModalOpen, setDepositModalOpen] = useState(false);
    const [isWithdrawModalOpen, setWithdrawModalOpen] = useState(false);
    const [depositAmount, setDepositAmount] = useState('');
    const [depositTxId, setDepositTxId] = useState('');
    const [withdrawAmount, setWithdrawAmount] = useState('');
    
    const userTransactions = useMemo(() =>
        transactions.filter(t => t.user_id === currentUser.id).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
        [transactions, currentUser.id]
    );

    const upiId = useMemo(() => settings.find(s => s.setting_key === 'upi_id')?.setting_value || 'Not Set', [settings]);
    const qrCodeUrl = useMemo(() => settings.find(s => s.setting_key === 'qr_code_url')?.setting_value || '', [settings]);

    const handleDepositSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if(!depositAmount || !depositTxId) {
            showNotification('All fields are required.', 'error');
            return;
        }
        const newDeposit: Deposit = {
            id: Date.now(),
            user_id: currentUser.id,
            amount: parseFloat(depositAmount),
            transaction_id: depositTxId,
            status: 'Pending',
            created_at: new Date().toISOString()
        };
        setDeposits(prev => [...prev, newDeposit]);
        showNotification('Deposit request submitted!', 'success');
        setDepositAmount('');
        setDepositTxId('');
        setDepositModalOpen(false);
    };

    const handleWithdrawSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const amount = parseFloat(withdrawAmount);
        if(!amount || amount <= 0) {
            showNotification('Please enter a valid amount.', 'error');
            return;
        }
        if (amount > currentUser.wallet_balance) {
            showNotification('Withdrawal amount cannot exceed balance.', 'error');
            return;
        }
        if(!currentUser.upi_id) {
            showNotification('Please add your UPI ID in Profile first.', 'error');
            return;
        }

        const newWithdrawal: Withdrawal = {
            id: Date.now(),
            user_id: currentUser.id,
            amount: amount,
            status: 'Pending',
            created_at: new Date().toISOString()
        };
        setWithdrawals(prev => [...prev, newWithdrawal]);
        showNotification('Withdrawal request submitted!', 'success');
        setWithdrawAmount('');
        setWithdrawModalOpen(false);
    };

    return (
        <div>
            <div className="bg-gray-800 rounded-lg p-6 text-center mb-6 shadow-lg">
                <p className="text-gray-400 text-sm">Current Balance</p>
                <p className="text-4xl font-bold text-sky-400 mt-2">{formatCurrency(currentUser.wallet_balance)}</p>
            </div>

            <div className="flex gap-4 mb-6">
                <button onClick={() => setDepositModalOpen(true)} className="flex-1 bg-green-500 text-white font-bold py-3 rounded-lg hover:bg-green-600 transition"><i className="fas fa-arrow-down mr-2"></i>Add Money</button>
                <button onClick={() => setWithdrawModalOpen(true)} className="flex-1 bg-blue-500 text-white font-bold py-3 rounded-lg hover:bg-blue-600 transition"><i className="fas fa-arrow-up mr-2"></i>Withdraw</button>
            </div>

            <h3 className="text-lg font-bold text-gray-300 mb-2">Transaction History</h3>
            <div className="space-y-2">
                {userTransactions.length > 0 ? userTransactions.map(tx => (
                    <div key={tx.id} className="bg-gray-800 p-3 rounded-lg flex justify-between items-center">
                        <div>
                            <p className="font-semibold">{tx.description}</p>
                            <p className="text-xs text-gray-400">{formatDate(tx.created_at)}</p>
                        </div>
                        <p className={`font-bold ${tx.type === 'credit' ? 'text-green-400' : 'text-red-400'}`}>
                            {tx.type === 'credit' ? '+' : '-'} {formatCurrency(tx.amount)}
                        </p>
                    </div>
                )) : <p className="text-gray-500 text-center py-4">No transactions yet.</p>}
            </div>

            {/* Deposit Modal */}
            <Modal isOpen={isDepositModalOpen} onClose={() => setDepositModalOpen(false)} title="Add Money">
                <div className="text-center">
                    {qrCodeUrl ? 
                        <img src={qrCodeUrl} alt="UPI QR Code" className="w-48 h-48 mx-auto rounded-lg mb-4 border-4 border-sky-400" />
                        : <div className="w-48 h-48 mx-auto rounded-lg mb-4 border-4 border-sky-400 bg-gray-700 flex items-center justify-center text-gray-400">QR Not Set</div>
                    }
                    <p className="text-gray-300 mb-1">Scan QR or use UPI ID:</p>
                    <p className="font-mono bg-gray-700 p-2 rounded text-sky-400 mb-6">{upiId}</p>
                    <form onSubmit={handleDepositSubmit} className="text-left space-y-4">
                        <input type="number" placeholder="Amount Paid (₹)" value={depositAmount} onChange={e => setDepositAmount(e.target.value)} required className="w-full bg-gray-700 p-3 rounded focus:outline-none focus:ring-2 focus:ring-sky-400" />
                        <input type="text" placeholder="UPI Transaction ID" value={depositTxId} onChange={e => setDepositTxId(e.target.value)} required className="w-full bg-gray-700 p-3 rounded focus:outline-none focus:ring-2 focus:ring-sky-400" />
                        <button type="submit" className="w-full bg-sky-500 hover:bg-sky-600 text-white font-bold py-2 rounded transition">Submit Request</button>
                    </form>
                </div>
            </Modal>

            {/* Withdraw Modal */}
            <Modal isOpen={isWithdrawModalOpen} onClose={() => setWithdrawModalOpen(false)} title="Withdraw Money">
                 {!currentUser.upi_id ? (
                     <div className="text-center text-yellow-400 bg-yellow-900/50 p-4 rounded-lg">
                        <i className="fas fa-exclamation-triangle mr-2"></i>
                        Please add your UPI ID in the Profile page before making a withdrawal request.
                    </div>
                 ) : (
                    <form onSubmit={handleWithdrawSubmit} className="space-y-4">
                        <p className="text-gray-400 text-sm">Amount will be sent to:</p>
                        <p className="font-mono bg-gray-700 p-2 rounded text-sky-400">{currentUser.upi_id}</p>
                        <input type="number" placeholder="Amount to Withdraw (₹)" value={withdrawAmount} onChange={e => setWithdrawAmount(e.target.value)} required className="w-full bg-gray-700 p-3 rounded focus:outline-none focus:ring-2 focus:ring-sky-400" />
                        <button type="submit" className="w-full bg-blue-500 hover:bg-blue-600 text-white font-bold py-2 rounded transition">Request Withdrawal</button>
                    </form>
                 )}
            </Modal>
        </div>
    );
};

const ProfilePage: React.FC<{ 
    currentUser: User; 
    setCurrentUser: (user: User) => void; 
    setUsers: React.Dispatch<React.SetStateAction<User[]>>; 
    handleLogout: () => void; 
    showNotification: (message: string, type: 'success' | 'error') => void;
    settings: Setting[];
}> = ({ currentUser, setCurrentUser, setUsers, handleLogout, showNotification, settings }) => {
    const [username, setUsername] = useState(currentUser.username);
    const [email, setEmail] = useState(currentUser.email);
    const [upiId, setUpiId] = useState(currentUser.upi_id || '');

    const adminEmail = useMemo(() => settings.find(s => s.setting_key === 'admin_email')?.setting_value || 'Not Set', [settings]);
    const adminPhone = useMemo(() => settings.find(s => s.setting_key === 'admin_phone')?.setting_value || 'Not Set', [settings]);

    const handleUpdate = (e: React.FormEvent) => {
        e.preventDefault();
        const updatedUser = { ...currentUser, username, email, upi_id: upiId };
        setUsers(prev => prev.map(u => u.id === currentUser.id ? updatedUser : u));
        setCurrentUser(updatedUser);
        showNotification('Profile updated successfully!', 'success');
    };
    
    return (
        <div className="space-y-6">
            <h2 className="text-2xl font-bold text-sky-400">My Profile</h2>
            <form onSubmit={handleUpdate} className="space-y-4 bg-gray-800 p-4 rounded-lg">
                <div>
                    <label className="text-sm text-gray-400">Username</label>
                    <input type="text" value={username} onChange={e => setUsername(e.target.value)} className="w-full bg-gray-700 p-2 rounded mt-1" />
                </div>
                 <div>
                    <label className="text-sm text-gray-400">Email</label>
                    <input type="email" value={email} onChange={e => setEmail(e.target.value)} className="w-full bg-gray-700 p-2 rounded mt-1" />
                </div>
                <div>
                    <label className="text-sm text-gray-400">Your UPI ID (for withdrawals)</label>
                    <input type="text" placeholder="yourname@upi" value={upiId} onChange={e => setUpiId(e.target.value)} className="w-full bg-gray-700 p-2 rounded mt-1" />
                </div>
                <button type="submit" className="w-full bg-sky-500 text-white font-bold py-2 rounded-lg hover:bg-sky-600 transition">Update Profile</button>
            </form>

            <div className="bg-gray-800 p-4 rounded-lg">
                <h3 className="font-bold text-lg text-white mb-2">Contact Details</h3>
                <p className="text-sm text-gray-400"><i className="fas fa-envelope w-4 mr-2 text-sky-400"></i> {adminEmail}</p>
                <p className="text-sm text-gray-400"><i className="fas fa-phone w-4 mr-2 text-sky-400"></i> {adminPhone}</p>
            </div>

            <button onClick={handleLogout} className="w-full bg-red-600 text-white font-bold py-2 rounded-lg hover:bg-red-700 transition">
                <i className="fas fa-sign-out-alt mr-2"></i>Logout
            </button>
        </div>
    );
};

const EncryptedMessageContent: React.FC<{ciphertext: string; privateKey: JsonWebKey}> = ({ ciphertext, privateKey }) => {
    const [decryptedText, setDecryptedText] = useState<string | null>(null);

    useEffect(() => {
        let isMounted = true;
        const decrypt = async () => {
            const plaintext = await cryptoUtils.decryptMessage(ciphertext, privateKey);
            if(isMounted) {
                setDecryptedText(plaintext);
            }
        };
        decrypt();

        return () => { isMounted = false; };
    }, [ciphertext, privateKey]);

    if (decryptedText === null) {
        return <p className="italic text-sm">Decrypting...</p>;
    }

    return <p>{decryptedText}</p>;
};


const ChatPage: React.FC<{ 
    currentUser: User; 
    chatMessages: ChatMessage[]; 
    setChatMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
    typingStatus: Record<string, boolean>;
    setTypingStatus: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
    aiActiveForUser: Record<number, boolean>;
    adminPublicKey?: JsonWebKey;
}> = ({ currentUser, chatMessages, setChatMessages, typingStatus, setTypingStatus, aiActiveForUser, adminPublicKey }) => {
    const [message, setMessage] = useState('');
    const chatContainerRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const typingTimeoutRef = useRef<number | null>(null);

    const userChatMessages = useMemo(() =>
        chatMessages.filter(m => m.user_id === currentUser.id).sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()),
        [chatMessages, currentUser.id]
    );

    const isAiCurrentlyActive = aiActiveForUser[currentUser.id] !== false;

    useEffect(() => {
        if (chatContainerRef.current) {
            chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
        }
    }, [userChatMessages, typingStatus]);

    const getAiResponse = async (userMessage: string) => {
        const assistantTypingKey = `assistant_${currentUser.id}`;
        setTypingStatus(prev => ({ ...prev, [assistantTypingKey]: true }));
        try {
            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash',
                contents: userMessage,
                config: {
                    systemInstruction: "You are a friendly and helpful customer support assistant for BOSSPLAY, a tournament app. Your primary goal is to resolve user queries concisely. If you cannot solve the issue, tell the user that a support agent will be with them shortly.",
                }
            });

            const aiMessage: ChatMessage = {
                id: Date.now(),
                user_id: currentUser.id,
                sender: 'assistant',
                message: response.text,
                timestamp: new Date().toISOString(),
                isEncrypted: false,
            };
            setChatMessages(prev => [...prev, aiMessage]);

        } catch (error) {
            console.error("AI response error:", error);
            const errorMessage: ChatMessage = {
                id: Date.now(),
                user_id: currentUser.id,
                sender: 'assistant',
                message: "Sorry, I'm having trouble connecting right now. A support agent will be with you shortly.",
                timestamp: new Date().toISOString(),
                isEncrypted: false,
            };
            setChatMessages(prev => [...prev, errorMessage]);
        } finally {
             setTypingStatus(prev => ({ ...prev, [assistantTypingKey]: false }));
        }
    };

    const handleUserTyping = () => {
        const typingKey = `user_${currentUser.id}`;
        setTypingStatus(prev => ({ ...prev, [typingKey]: true }));
        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = window.setTimeout(() => {
            setTypingStatus(prev => ({ ...prev, [typingKey]: false }));
        }, 2000);
    };

    const handleSendMessage = async (e: React.FormEvent, attachment?: ChatMessage['attachment']) => {
        e.preventDefault();
        if (!message.trim() && !attachment) return;
        
        let messageToSend = message;
        let isEncrypted = false;

        if(!isAiCurrentlyActive && adminPublicKey) {
            messageToSend = await cryptoUtils.encryptMessage(message, adminPublicKey);
            isEncrypted = true;
        }

        const newMessage: ChatMessage = {
            id: Date.now(),
            user_id: currentUser.id,
            sender: 'user',
            message: messageToSend,
            timestamp: new Date().toISOString(),
            is_read: false,
            ...(attachment && { attachment }),
            isEncrypted,
        };
        setChatMessages(prev => [...prev, newMessage]);
        
        const userMessageContent = message;
        setMessage('');

        const typingKey = `user_${currentUser.id}`;
        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
        setTypingStatus(prev => ({ ...prev, [typingKey]: false }));

        // Trigger AI if it's active for this user
        if (isAiCurrentlyActive && userMessageContent) {
            getAiResponse(userMessageContent);
        }
    };

    const handleSendFile = (file: File) => {
        // NOTE: File attachments are not encrypted in this version for simplicity.
        const isImage = file.type.startsWith('image/');
        const reader = new FileReader();
        reader.onload = (e) => {
            const attachment: ChatMessage['attachment'] = {
                name: file.name,
                url: e.target?.result as string,
                type: isImage ? 'image' : 'file',
            };
            // Create a synthetic event to pass to handleSendMessage
            const syntheticEvent = { preventDefault: () => {} } as React.FormEvent;
            handleSendMessage(syntheticEvent, attachment);
        };
        reader.readAsDataURL(file);
    };

    const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            handleSendFile(e.target.files[0]);
        }
    };

    return (
        <div className="flex flex-col h-full bg-gray-800 rounded-lg">
             <h2 className="text-2xl font-bold text-sky-400 mb-4 px-4 pt-4">Support Chat</h2>
            <div ref={chatContainerRef} className="flex-grow p-4 space-y-4 overflow-y-auto bg-gray-900/50">
                {userChatMessages.length === 0 && (
                    <div className="text-center text-gray-400 py-8">
                        <p>Welcome to support! How can we help you today?</p>
                    </div>
                )}
                {userChatMessages.map(msg => (
                    <div key={msg.id} className={`flex items-end gap-2 ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                        {msg.sender !== 'user' && <i className={`fas ${msg.sender === 'assistant' ? 'fa-robot' : 'fa-user-shield'} text-xl text-gray-400 mb-2`}></i>}
                        <div className={`max-w-xs lg:max-w-md px-4 py-2 rounded-xl ${
                            msg.sender === 'user' ? 'bg-sky-500 text-white' : 
                            msg.sender === 'admin' ? 'bg-rose-500 text-white' : 
                            'bg-gray-700 text-gray-200'
                        }`}>
                            {msg.attachment && (
                                msg.attachment.type === 'image' ? (
                                    <img src={msg.attachment.url} alt={msg.attachment.name} className="max-w-[200px] rounded-lg mb-2 cursor-pointer" onClick={() => window.open(msg.attachment.url)}/>
                                ) : (
                                    <div className="bg-gray-500/50 p-2 rounded-lg mb-2 flex items-center">
                                        <i className="fas fa-file-alt mr-2"></i>
                                        <span className="text-sm truncate">{msg.attachment.name}</span>
                                    </div>
                                )
                            )}
                            {msg.message && (
                                msg.isEncrypted && msg.sender === 'admin' && currentUser.privateKey ?
                                <EncryptedMessageContent ciphertext={msg.message} privateKey={currentUser.privateKey} /> :
                                <p>{msg.message}</p>
                            )}
                            <div className="text-xs opacity-70 mt-1 flex items-center justify-end">
                                <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                {msg.sender === 'user' && (
                                    <i className={`fas fa-check-double ml-1.5 ${msg.is_read ? 'text-sky-300' : 'text-gray-400'}`}></i>
                                )}
                            </div>
                        </div>
                    </div>
                ))}
                {typingStatus[`admin_${currentUser.id}`] && (
                    <div className="flex justify-start">
                        <div className="max-w-xs lg:max-w-md px-4 py-2 rounded-xl bg-gray-700 text-gray-200">
                            <p className="italic text-sm">Admin is typing...</p>
                        </div>
                    </div>
                )}
                 {typingStatus[`assistant_${currentUser.id}`] && (
                    <div className="flex justify-start items-end gap-2">
                        <i className="fas fa-robot text-xl text-gray-400 mb-2"></i>
                        <div className="max-w-xs lg:max-w-md px-4 py-2 rounded-xl bg-gray-700 text-gray-200">
                            <p className="italic text-sm">Assistant is typing...</p>
                        </div>
                    </div>
                )}
            </div>
            <div className="p-4 border-t border-gray-700">
                <div className="text-center text-xs text-gray-400 mb-2">
                    {isAiCurrentlyActive ? (
                        <>
                            <i className="fas fa-unlock mr-2"></i>
                            <span>Chat with AI</span>
                        </>
                    ) : (
                        <>
                            <i className="fas fa-lock mr-2 text-green-400"></i>
                            <span className="text-green-400">End-to-end encrypted</span>
                        </>
                    )}
                </div>
                <form onSubmit={handleSendMessage} className="flex items-center gap-2">
                    <input type="file" ref={fileInputRef} onChange={onFileChange} className="hidden" accept="image/*,application/pdf,.doc,.docx" />
                    <button type="button" onClick={() => fileInputRef.current?.click()} className="text-gray-400 hover:text-sky-400 w-12 h-12 flex-shrink-0 flex items-center justify-center">
                        <i className="fas fa-paperclip"></i>
                    </button>
                    <input
                        type="text"
                        value={message}
                        onChange={e => { setMessage(e.target.value); handleUserTyping(); }}
                        placeholder="Type your message..."
                        className="w-full bg-gray-700 p-3 rounded-full text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-sky-400"
                    />
                    <button type="submit" className="bg-sky-500 text-white rounded-full w-12 h-12 flex-shrink-0 flex items-center justify-center">
                        <i className="fas fa-paper-plane"></i>
                    </button>
                </form>
            </div>
        </div>
    )
};


// --- ADMIN COMPONENTS ---
const AdminHeader: React.FC = () => (
    <header className="bg-gray-800 p-4 flex justify-between items-center sticky top-0 z-10 shadow-lg border-b border-gray-700">
      <h1 className="text-xl font-bold text-rose-500">Admin Panel</h1>
    </header>
);

const AdminBottomNav: React.FC<{ page: string; setPage: (page: string) => void; chatMessages: ChatMessage[] }> = ({ page, setPage, chatMessages }) => {
  const navItems = [
    { name: 'dashboard', icon: 'fa-chart-pie', label: 'Dashboard' },
    { name: 'tournaments', icon: 'fa-trophy', label: 'Tournaments' },
    { name: 'users', icon: 'fa-users-cog', label: 'Users' },
    { name: 'chats', icon: 'fa-headset', label: 'Chats' },
    { name: 'settings', icon: 'fa-cogs', label: 'Settings' },
  ];

  const unreadChatsCount = useMemo(() => {
    const unreadUserIds = new Set();
    chatMessages.forEach(msg => {
        if (msg.sender === 'user' && !msg.is_read) {
            unreadUserIds.add(msg.user_id);
        }
    });
    return unreadUserIds.size;
  }, [chatMessages]);

  return (
    <nav className="fixed bottom-0 left-0 right-0 bg-gray-800 max-w-md md:max-w-3xl lg:max-w-5xl mx-auto flex justify-around p-2 border-t border-gray-700">
      {navItems.map(item => (
        <button key={item.name} onClick={() => setPage(item.name)} className={`flex flex-col items-center w-1/5 text-xs relative transition-colors duration-200 ${page === item.name ? 'text-rose-500' : 'text-gray-400 hover:text-rose-400'}`}>
          {item.name === 'chats' && unreadChatsCount > 0 && (
            <span className="absolute top-0 right-2.5 bg-rose-600 text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
                {unreadChatsCount}
            </span>
          )}
          <i className={`fas ${item.icon} text-lg mb-1`}></i>
          {item.label}
        </button>
      ))}
    </nav>
  );
};

// --- ADMIN PAGES ---
const AdminLoginPage: React.FC<{setIsAdmin: (isAdmin: boolean) => void; showNotification: (message: string, type: 'success' | 'error') => void;}> = ({setIsAdmin, showNotification}) => {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');

    const handleLogin = (e: React.FormEvent) => {
        e.preventDefault();
        if(username === initialAdmin.username && password === initialAdmin.password_hash) {
            setIsAdmin(true);
            showNotification('Admin login successful!', 'success');
        } else {
            showNotification('Invalid admin credentials.', 'error');
        }
    }
    return (
    <div className="flex flex-col items-center justify-center h-full">
        <h1 className="text-4xl font-bold text-rose-500 mb-8">Admin Login</h1>
        <div className="w-full bg-gray-800 p-6 rounded-lg shadow-lg">
            <form onSubmit={handleLogin} className="space-y-4">
                <input type="text" placeholder="Username" value={username} onChange={e => setUsername(e.target.value)} required className="w-full bg-gray-700 p-3 rounded text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-rose-500" />
                <input type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} required className="w-full bg-gray-700 p-3 rounded text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-rose-500" />
                <button type="submit" className="w-full bg-rose-600 hover:bg-rose-700 text-white font-bold py-3 rounded transition-colors">Login</button>
            </form>
        </div>
    </div>
  );
}

const AdminDashboardPage: React.FC<{setAdminPage: (page: string) => void; users: User[]; tournaments: Tournament[]; deposits: Deposit[]; withdrawals: Withdrawal[]}> = ({ setAdminPage, users, tournaments, deposits, withdrawals }) => {
    const totalPrize = tournaments.filter(t => t.status === 'Completed').reduce((sum, t) => sum + (t.winners?.reduce((pSum, w) => pSum + w.prize_amount, 0) || 0), 0);
    const totalRevenue = tournaments.reduce((sum, t) => sum + (t.prize_pool * (t.commission_percentage / 100)), 0);
    
    const pendingDepositsCount = deposits.filter(d => d.status === 'Pending').length;
    const pendingWithdrawalsCount = withdrawals.filter(w => w.status === 'Pending').length;

    const stats = [
        { label: 'Total Users', value: users.length, icon: 'fa-users', color: 'text-blue-400' },
        { label: 'Total Tournaments', value: tournaments.length, icon: 'fa-trophy', color: 'text-yellow-400' },
        { label: 'Prize Distributed', value: formatCurrency(totalPrize), icon: 'fa-rupee-sign', color: 'text-green-400' },
        { label: 'Total Revenue', value: formatCurrency(totalRevenue), icon: 'fa-chart-line', color: 'text-sky-400' },
    ];
    return (
        <div>
            <h2 className="text-2xl font-bold mb-4 text-rose-500">Dashboard</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {stats.map(stat => (
                    <div key={stat.label} className="bg-gray-800 p-4 rounded-lg flex flex-col items-center justify-center">
                        <i className={`fas ${stat.icon} text-3xl mb-2 ${stat.color}`}></i>
                        <p className="text-2xl font-bold">{stat.value}</p>
                        <p className="text-sm text-gray-400">{stat.label}</p>
                    </div>
                ))}
            </div>

            <div className="mt-6">
                <h3 className="text-lg font-bold text-gray-300 mb-3">Pending Actions</h3>
                <div className="space-y-3">
                    <button onClick={() => setAdminPage('deposits')} className="w-full flex justify-between items-center bg-gray-800 p-4 rounded-lg hover:bg-gray-700 transition">
                        <div className="flex items-center">
                            <i className="fas fa-arrow-down fa-fw text-green-400 mr-3"></i>
                            <span className="font-semibold">Deposit Requests</span>
                        </div>
                        {pendingDepositsCount > 0 && (
                            <span className="bg-rose-500 text-white text-xs font-bold w-6 h-6 rounded-full flex items-center justify-center">{pendingDepositsCount}</span>
                        )}
                    </button>
                    <button onClick={() => setAdminPage('withdrawals')} className="w-full flex justify-between items-center bg-gray-800 p-4 rounded-lg hover:bg-gray-700 transition">
                         <div className="flex items-center">
                            <i className="fas fa-arrow-up fa-fw text-blue-400 mr-3"></i>
                            <span className="font-semibold">Withdrawal Requests</span>
                        </div>
                        {pendingWithdrawalsCount > 0 && (
                             <span className="bg-rose-500 text-white text-xs font-bold w-6 h-6 rounded-full flex items-center justify-center">{pendingWithdrawalsCount}</span>
                        )}
                    </button>
                </div>
            </div>

             <div className="mt-6 grid grid-cols-2 gap-4">
                <button onClick={() => setAdminPage('create_tournament')} className="w-full bg-rose-600 text-white font-bold py-3 rounded-lg hover:bg-rose-700 transition">
                    <i className="fas fa-plus mr-2"></i>Create Tournament
                </button>
                 <button onClick={() => setAdminPage('users')} className="w-full bg-blue-600 text-white font-bold py-3 rounded-lg hover:bg-blue-700 transition">
                    <i className="fas fa-users-cog mr-2"></i>Manage Users
                </button>
            </div>
        </div>
    );
}

const AdminCreateTournamentPage: React.FC<{
    setAdminPage: (page: string) => void;
    setTournaments: React.Dispatch<React.SetStateAction<Tournament[]>>;
    showNotification: (message: string, type: 'success' | 'error') => void;
}> = ({ setAdminPage, setTournaments, showNotification }) => {
    const [title, setTitle] = useState('');
    const [gameName, setGameName] = useState('');
    const [entryFee, setEntryFee] = useState('');
    const [prizePool, setPrizePool] = useState('');
    const [matchTime, setMatchTime] = useState('');
    const [commission, setCommission] = useState('');
    const [rules, setRules] = useState('');

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!title || !gameName || !entryFee || !prizePool || !matchTime || !commission) {
            showNotification('All fields are required.', 'error');
            return;
        }

        const newTournament: Tournament = {
            id: Date.now(),
            title,
            game_name: gameName,
            entry_fee: parseFloat(entryFee),
            prize_pool: parseFloat(prizePool),
            match_time: new Date(matchTime).toISOString(),
            commission_percentage: parseFloat(commission),
            status: 'Upcoming',
            rules: rules,
        };

        setTournaments(prev => [newTournament, ...prev]);
        showNotification('Tournament created successfully!', 'success');
        setAdminPage('tournaments');
    };

    return (
        <div>
            <div className="flex items-center mb-4">
                <button onClick={() => setAdminPage('dashboard')} className="mr-4 text-rose-500"><i className="fas fa-arrow-left"></i></button>
                <h2 className="text-2xl font-bold text-rose-500">Create Tournament</h2>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4 bg-gray-800 p-4 rounded-lg">
                <div>
                    <label className="text-sm text-gray-400">Title</label>
                    <input type="text" value={title} onChange={e => setTitle(e.target.value)} className="w-full bg-gray-700 p-2 rounded mt-1 focus:outline-none focus:ring-2 focus:ring-rose-500" />
                </div>
                 <div>
                    <label className="text-sm text-gray-400">Game Name</label>
                    <input type="text" value={gameName} onChange={e => setGameName(e.target.value)} className="w-full bg-gray-700 p-2 rounded mt-1 focus:outline-none focus:ring-2 focus:ring-rose-500" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label className="text-sm text-gray-400">Entry Fee (₹)</label>
                        <input type="number" value={entryFee} onChange={e => setEntryFee(e.target.value)} className="w-full bg-gray-700 p-2 rounded mt-1 focus:outline-none focus:ring-2 focus:ring-rose-500" min="0" />
                    </div>
                     <div>
                        <label className="text-sm text-gray-400">Prize Pool (₹)</label>
                        <input type="number" value={prizePool} onChange={e => setPrizePool(e.target.value)} className="w-full bg-gray-700 p-2 rounded mt-1 focus:outline-none focus:ring-2 focus:ring-rose-500" min="0" />
                    </div>
                </div>
                <div>
                    <label className="text-sm text-gray-400">Match Time</label>
                    <input type="datetime-local" value={matchTime} onChange={e => setMatchTime(e.target.value)} className="w-full bg-gray-700 p-2 rounded mt-1 focus:outline-none focus:ring-2 focus:ring-rose-500" />
                </div>
                <div>
                    <label className="text-sm text-gray-400">Commission (%)</label>
                    <input type="number" value={commission} onChange={e => setCommission(e.target.value)} className="w-full bg-gray-700 p-2 rounded mt-1 focus:outline-none focus:ring-2 focus:ring-rose-500" min="0" max="100" />
                </div>
                 <div>
                    <label className="text-sm text-gray-400">Tournament Rules</label>
                    <textarea value={rules} onChange={e => setRules(e.target.value)} rows={4} placeholder="1. Rule one..." className="w-full bg-gray-700 p-2 rounded mt-1 focus:outline-none focus:ring-2 focus:ring-rose-500"></textarea>
                </div>
                <button type="submit" className="w-full bg-rose-600 text-white font-bold py-2 rounded-lg hover:bg-rose-700 transition">Create Tournament</button>
            </form>
        </div>
    );
};

const AdminTournamentsPage: React.FC<{tournaments: Tournament[]; setAdminPage: (page: string) => void; setSelectedTournamentId: (id: number) => void;}> = ({ tournaments, setAdminPage, setSelectedTournamentId }) => {

    const handleManage = (id: number) => {
        setSelectedTournamentId(id);
        setAdminPage('manage_tournament');
    }

    const groupedTournaments = useMemo(() => {
        const groups: Record<Tournament['status'], Tournament[]> = {
            Upcoming: [],
            Live: [],
            Completed: [],
        };
        tournaments.forEach(t => groups[t.status].push(t));
        return groups;
    }, [tournaments]);

    const renderTournamentList = (list: Tournament[]) => {
        if(list.length === 0) return <p className="text-gray-500 text-center py-4">No tournaments in this category.</p>;

        return list.map(t => (
             <div key={t.id} className="bg-gray-800 p-3 rounded-lg flex justify-between items-center">
                <div>
                    <p className="font-bold">{t.title}</p>
                    <p className="text-sm text-gray-400">{t.game_name} - {formatDate(t.match_time)}</p>
                </div>
                <button onClick={() => handleManage(t.id)} className="bg-rose-600 text-white font-semibold text-xs py-1 px-3 rounded-full hover:bg-rose-700">Manage</button>
            </div>
        ))
    };

    return (
        <div>
            <div className="flex justify-between items-center mb-4">
                <h2 className="text-2xl font-bold text-rose-500">Manage Tournaments</h2>
                <button onClick={() => setAdminPage('create_tournament')} className="bg-rose-600 text-white font-bold py-2 px-4 rounded-lg hover:bg-rose-700 transition text-sm">
                    <i className="fas fa-plus mr-2"></i>Create New
                </button>
            </div>
             <div className="space-y-6">
                <div>
                    <h3 className="text-lg font-semibold text-yellow-400 mb-2">Live</h3>
                    <div className="space-y-2">
                        {renderTournamentList(groupedTournaments.Live)}
                    </div>
                </div>
                 <div>
                    <h3 className="text-lg font-semibold text-green-400 mb-2">Upcoming</h3>
                    <div className="space-y-2">
                        {renderTournamentList(groupedTournaments.Upcoming)}
                    </div>
                </div>
                 <div>
                    <h3 className="text-lg font-semibold text-gray-400 mb-2">Completed</h3>
                    <div className="space-y-2">
                        {renderTournamentList(groupedTournaments.Completed)}
                    </div>
                </div>
             </div>
        </div>
    )
}

const AdminManageTournamentPage: React.FC<{
    tournament: Tournament;
    setTournaments: React.Dispatch<React.SetStateAction<Tournament[]>>;
    users: User[];
    setUsers: React.Dispatch<React.SetStateAction<User[]>>;
    participants: Participant[];
    setTransactions: React.Dispatch<React.SetStateAction<Transaction[]>>;
    showNotification: (message: string, type: 'success' | 'error') => void;
    setAdminPage: (page: string) => void;
}> = ({ tournament, setTournaments, users, setUsers, participants, setTransactions, showNotification, setAdminPage }) => {
    
    // Edit Details State
    const [title, setTitle] = useState(tournament.title);
    const [gameName, setGameName] = useState(tournament.game_name);
    const [entryFee, setEntryFee] = useState(String(tournament.entry_fee));
    const [prizePool, setPrizePool] = useState(String(tournament.prize_pool));
    const [matchTime, setMatchTime] = useState(tournament.match_time.substring(0, 16));
    const [commission, setCommission] = useState(String(tournament.commission_percentage));
    const [roomId, setRoomId] = useState(tournament.room_id || '');
    const [roomPassword, setRoomPassword] = useState(tournament.room_password || '');
    const [rules, setRules] = useState(tournament.rules || '');

    // Winners State
    const [firstPrize, setFirstPrize] = useState('50');
    const [secondPrize, setSecondPrize] = useState('30');
    const [thirdPrize, setThirdPrize] = useState('20');
    const [firstWinner, setFirstWinner] = useState('');
    const [secondWinner, setSecondWinner] = useState('');
    const [thirdWinner, setThirdWinner] = useState('');

    const tournamentParticipants = useMemo(() => {
        const pIds = participants.filter(p => p.tournament_id === tournament.id).map(p => p.user_id);
        return users.filter(u => pIds.includes(u.id));
    }, [participants, users, tournament.id]);

    const handleDetailsUpdate = (e: React.FormEvent) => {
        e.preventDefault();
        const updatedTournament: Tournament = {
            ...tournament,
            title,
            game_name: gameName,
            entry_fee: parseFloat(entryFee),
            prize_pool: parseFloat(prizePool),
            match_time: new Date(matchTime).toISOString(),
            commission_percentage: parseFloat(commission),
            room_id: roomId,
            room_password: roomPassword,
            rules: rules,
        };
        setTournaments(prev => prev.map(t => t.id === tournament.id ? updatedTournament : t));
        showNotification('Tournament details updated!', 'success');
    }

    const handleDeclareWinners = (e: React.FormEvent) => {
        e.preventDefault();
        const p1 = parseFloat(firstPrize) || 0;
        const p2 = parseFloat(secondPrize) || 0;
        const p3 = parseFloat(thirdPrize) || 0;
        const totalPercentage = p1 + p2 + p3;
        
        if (totalPercentage > 100) {
            showNotification('Total prize percentage cannot exceed 100.', 'error');
            return;
        }

        const winnerIds = [firstWinner, secondWinner, thirdWinner].filter(Boolean);
        if (new Set(winnerIds).size !== winnerIds.length) {
            showNotification('Cannot select the same winner for multiple positions.', 'error');
            return;
        }
        if (!firstWinner) {
            showNotification('First place winner must be selected.', 'error');
            return;
        }

        const newWinners: { rank: number; user_id: number; prize_amount: number }[] = [];
        const newTransactions: Transaction[] = [];
        const userUpdates: { [userId: number]: number } = {};

        const processWinner = (userIdStr: string, rank: number, percentage: number) => {
            if (!userIdStr) return;
            const userId = parseInt(userIdStr, 10);
            const prizeAmount = (tournament.prize_pool * percentage) / 100;
            
            newWinners.push({ rank, user_id: userId, prize_amount: prizeAmount });
            
            newTransactions.push({
                id: Date.now() + rank,
                user_id: userId,
                amount: prizeAmount,
                type: 'credit',
                description: `Rank #${rank} prize for ${tournament.title}`,
                created_at: new Date().toISOString()
            });

            userUpdates[userId] = (userUpdates[userId] || 0) + prizeAmount;
        };

        processWinner(firstWinner, 1, p1);
        processWinner(secondWinner, 2, p2);
        processWinner(thirdWinner, 3, p3);

        // Update user balances
        setUsers(prev => prev.map(u => userUpdates[u.id] ? { ...u, wallet_balance: u.wallet_balance + userUpdates[u.id] } : u));
        
        // Add new transactions
        setTransactions(prev => [...prev, ...newTransactions]);

        // Update tournament status and winners
        setTournaments(prev => prev.map(t => t.id === tournament.id ? { ...t, status: 'Completed', winners: newWinners } : t));
        
        showNotification('Winners declared and prizes distributed!', 'success');
    };
    
    return (
        <div>
             <div className="flex items-center mb-4">
                <button onClick={() => setAdminPage('tournaments')} className="mr-4 text-rose-500"><i className="fas fa-arrow-left"></i></button>
                <h2 className="text-2xl font-bold text-rose-500 truncate">Manage: {tournament.title}</h2>
            </div>
            
            <form onSubmit={handleDetailsUpdate} className="space-y-4 bg-gray-800 p-4 rounded-lg mb-6">
                 <h3 className="text-lg font-semibold text-gray-200 border-b border-gray-700 pb-2">Edit Details</h3>
                 <input type="text" value={title} onChange={e => setTitle(e.target.value)} className="w-full bg-gray-700 p-2 rounded focus:outline-none focus:ring-2 focus:ring-rose-500" placeholder="Title" />
                 <input type="text" value={gameName} onChange={e => setGameName(e.target.value)} className="w-full bg-gray-700 p-2 rounded focus:outline-none focus:ring-2 focus:ring-rose-500" placeholder="Game Name" />
                 <div className="grid grid-cols-2 gap-4">
                    <input type="number" value={entryFee} onChange={e => setEntryFee(e.target.value)} className="w-full bg-gray-700 p-2 rounded focus:outline-none focus:ring-2 focus:ring-rose-500" placeholder="Entry Fee"/>
                    <input type="number" value={prizePool} onChange={e => setPrizePool(e.target.value)} className="w-full bg-gray-700 p-2 rounded focus:outline-none focus:ring-2 focus:ring-rose-500" placeholder="Prize Pool" />
                 </div>
                 <input type="datetime-local" value={matchTime} onChange={e => setMatchTime(e.target.value)} className="w-full bg-gray-700 p-2 rounded focus:outline-none focus:ring-2 focus:ring-rose-500" />
                 <input type="number" value={commission} onChange={e => setCommission(e.target.value)} className="w-full bg-gray-700 p-2 rounded focus:outline-none focus:ring-2 focus:ring-rose-500" placeholder="Commission %"/>
                 
                 <h3 className="text-lg font-semibold text-gray-200 border-b border-gray-700 pb-2 pt-2">Room Details</h3>
                  <div className="grid grid-cols-2 gap-4">
                    <input type="text" value={roomId} onChange={e => setRoomId(e.target.value)} className="w-full bg-gray-700 p-2 rounded focus:outline-none focus:ring-2 focus:ring-rose-500" placeholder="Room ID"/>
                    <input type="text" value={roomPassword} onChange={e => setRoomPassword(e.target.value)} className="w-full bg-gray-700 p-2 rounded focus:outline-none focus:ring-2 focus:ring-rose-500" placeholder="Room Password" />
                 </div>
                 
                 <h3 className="text-lg font-semibold text-gray-200 border-b border-gray-700 pb-2 pt-2">Rules</h3>
                 <textarea value={rules} onChange={e => setRules(e.target.value)} rows={4} placeholder="1. Rule one..." className="w-full bg-gray-700 p-2 rounded focus:outline-none focus:ring-2 focus:ring-rose-500"></textarea>

                 <button type="submit" className="w-full bg-blue-600 text-white font-bold py-2 rounded-lg hover:bg-blue-700 transition">Save Changes</button>
            </form>

            {tournament.status !== 'Completed' ? (
                <form onSubmit={handleDeclareWinners} className="space-y-4 bg-gray-800 p-4 rounded-lg">
                    <h3 className="text-lg font-semibold text-gray-200 border-b border-gray-700 pb-2">Declare Winners</h3>
                     <p className="text-sm text-gray-400">Total Participants: {tournamentParticipants.length}</p>
                     
                     <div className="space-y-2">
                        <label className="text-sm font-semibold text-gray-300">Prize Distribution (%)</label>
                        <div className="flex gap-2">
                            <input type="number" value={firstPrize} onChange={e => setFirstPrize(e.target.value)} className="w-1/3 bg-gray-700 p-2 rounded text-center" placeholder="1st %" />
                            <input type="number" value={secondPrize} onChange={e => setSecondPrize(e.target.value)} className="w-1/3 bg-gray-700 p-2 rounded text-center" placeholder="2nd %" />
                            <input type="number" value={thirdPrize} onChange={e => setThirdPrize(e.target.value)} className="w-1/3 bg-gray-700 p-2 rounded text-center" placeholder="3rd %" />
                        </div>
                     </div>

                    <WinnerSelect label="1st Place Winner" value={firstWinner} onChange={setFirstWinner} participants={tournamentParticipants} exclude={[secondWinner, thirdWinner]} />
                    <WinnerSelect label="2nd Place Winner" value={secondWinner} onChange={setSecondWinner} participants={tournamentParticipants} exclude={[firstWinner, thirdWinner]} />
                    <WinnerSelect label="3rd Place Winner" value={thirdWinner} onChange={setThirdWinner} participants={tournamentParticipants} exclude={[firstWinner, secondWinner]} />
                     
                    <button type="submit" className="w-full bg-rose-600 text-white font-bold py-2 rounded-lg hover:bg-rose-700 transition">Declare & Distribute</button>
                </form>
            ) : (
                 <div className="bg-gray-800 p-4 rounded-lg">
                    <h3 className="text-lg font-semibold text-gray-200 border-b border-gray-700 pb-2">Winners</h3>
                    <div className="space-y-2 mt-2">
                        {tournament.winners?.sort((a,b) => a.rank - b.rank).map(winner => {
                            const user = users.find(u => u.id === winner.user_id);
                            return (
                                <div key={winner.rank} className="flex justify-between items-center bg-gray-700 p-2 rounded">
                                    <p><span className="font-bold text-yellow-400">#{winner.rank}</span> {user?.username}</p>
                                    <p className="font-semibold text-green-400">+{formatCurrency(winner.prize_amount)}</p>
                                </div>
                            )
                        })}
                    </div>
                 </div>
            )}
        </div>
    )
}

const WinnerSelect: React.FC<{label: string, value: string, onChange: (val: string) => void, participants: User[], exclude: string[]}> = ({label, value, onChange, participants, exclude}) => (
    <div>
        <label className="text-sm text-gray-400">{label}</label>
        <select value={value} onChange={e => onChange(e.target.value)} className="w-full bg-gray-700 p-2 rounded mt-1">
            <option value="">-- Select --</option>
            {participants.map(p => (
                <option key={p.id} value={p.id} disabled={exclude.includes(String(p.id))}>
                    {p.username}
                </option>
            ))}
        </select>
    </div>
);


const AdminSettingsPage: React.FC<{settings: Setting[]; setSettings: React.Dispatch<React.SetStateAction<Setting[]>>; showNotification: (message: string, type: 'success' | 'error') => void;}> = ({settings, setSettings, showNotification}) => {
    const getSetting = (key: Setting['setting_key']) => settings.find(s => s.setting_key === key)?.setting_value || '';
    
    const [upiId, setUpiId] = useState(getSetting('upi_id'));
    const [qrUrl, setQrUrl] = useState(getSetting('qr_code_url'));
    const [adminEmail, setAdminEmail] = useState(getSetting('admin_email'));
    const [adminPhone, setAdminPhone] = useState(getSetting('admin_phone'));


    const handleSave = (e: React.FormEvent) => {
        e.preventDefault();
        const updatedSettings: Setting[] = [
            { setting_key: 'upi_id', setting_value: upiId },
            { setting_key: 'qr_code_url', setting_value: qrUrl },
            { setting_key: 'admin_email', setting_value: adminEmail },
            { setting_key: 'admin_phone', setting_value: adminPhone },
        ];
        
        setSettings(prevSettings => {
            const newSettings = [...prevSettings];
            updatedSettings.forEach(updated => {
                const index = newSettings.findIndex(s => s.setting_key === updated.setting_key);
                if (index > -1) {
                    newSettings[index] = updated;
                } else {
                    newSettings.push(updated);
                }
            });
            return newSettings;
        });

        showNotification('Settings saved successfully!', 'success');
    }

    return (
         <div>
            <h2 className="text-2xl font-bold mb-4 text-rose-500">App Settings</h2>
            <form onSubmit={handleSave} className="space-y-6 bg-gray-800 p-4 rounded-lg">
                <div className='space-y-4'>
                    <h3 className="text-lg font-semibold text-gray-200 border-b border-gray-700 pb-2">Payment Settings</h3>
                     <div>
                        <label className="text-sm text-gray-400">Your UPI ID</label>
                        <input type="text" value={upiId} onChange={e => setUpiId(e.target.value)} className="w-full bg-gray-700 p-2 rounded mt-1" />
                    </div>
                     <div>
                        <label className="text-sm text-gray-400">QR Code Image URL</label>
                        <input type="text" value={qrUrl} onChange={e => setQrUrl(e.target.value)} className="w-full bg-gray-700 p-2 rounded mt-1" />
                        <p className="text-xs text-gray-500 mt-1">For this demo, enter an image URL. In a real app, this would be a file upload.</p>
                        {qrUrl && <img src={qrUrl} alt="QR Preview" className="mt-2 w-32 h-32 rounded border-2 border-gray-600"/>}
                    </div>
                </div>

                <div className='space-y-4'>
                    <h3 className="text-lg font-semibold text-gray-200 border-b border-gray-700 pb-2">Contact Settings</h3>
                    <div>
                        <label className="text-sm text-gray-400">Support Email</label>
                        <input type="email" value={adminEmail} onChange={e => setAdminEmail(e.target.value)} className="w-full bg-gray-700 p-2 rounded mt-1" />
                    </div>
                    <div>
                        <label className="text-sm text-gray-400">Support Phone</label>
                        <input type="tel" value={adminPhone} onChange={e => setAdminPhone(e.target.value)} className="w-full bg-gray-700 p-2 rounded mt-1" />
                    </div>
                </div>
                
                <button type="submit" className="w-full bg-rose-600 text-white font-bold py-2 rounded-lg hover:bg-rose-700 transition">Save Settings</button>
            </form>
        </div>
    )
}

const AdminUsersPage: React.FC<{
  users: User[];
  setUsers: React.Dispatch<React.SetStateAction<User[]>>;
  setParticipants: React.Dispatch<React.SetStateAction<Participant[]>>;
  setTransactions: React.Dispatch<React.SetStateAction<Transaction[]>>;
  setDeposits: React.Dispatch<React.SetStateAction<Deposit[]>>;
  setWithdrawals: React.Dispatch<React.SetStateAction<Withdrawal[]>>;
  setChatMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  showNotification: (message: string, type: 'success' | 'error') => void;
}> = ({ users, setUsers, setParticipants, setTransactions, setDeposits, setWithdrawals, setChatMessages, showNotification }) => {
    const [userToModify, setUserToModify] = useState<User | null>(null);
    const [isConfirmModalOpen, setConfirmModalOpen] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');

    const filteredUsers = useMemo(() => {
        if (!searchTerm) {
            return users;
        }
        return users.filter(user => 
            user.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
            user.email.toLowerCase().includes(searchTerm.toLowerCase())
        );
    }, [users, searchTerm]);

    const handleToggleBlock = (userId: number) => {
        const user = users.find(u => u.id === userId);
        setUsers(prev => prev.map(u => u.id === userId ? { ...u, status: u.status === 'active' ? 'blocked' : 'active' } : u));
        showNotification(`User ${user?.username} has been ${user?.status === 'active' ? 'blocked' : 'unblocked'}.`, 'success');
    };
    
    const openConfirmModal = (user: User) => {
        setUserToModify(user);
        setConfirmModalOpen(true);
    };

    const handleRemoveUser = () => {
        if (!userToModify) return;
        const userId = userToModify.id;
        
        setUsers(prev => prev.filter(u => u.id !== userId));
        setParticipants(prev => prev.filter(p => p.user_id !== userId));
        setTransactions(prev => prev.filter(t => t.user_id !== userId));
        setDeposits(prev => prev.filter(d => d.user_id !== userId));
        setWithdrawals(prev => prev.filter(w => w.user_id !== userId));
        setChatMessages(prev => prev.filter(c => c.user_id !== userId));
        
        showNotification(`User ${userToModify.username} has been removed.`, 'success');
        setConfirmModalOpen(false);
        setUserToModify(null);
    };

    return (
        <div>
            <h2 className="text-2xl font-bold mb-4 text-rose-500">Manage Users</h2>

            <div className="mb-4">
                <input 
                    type="text"
                    placeholder="Search by username or email..."
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    className="w-full bg-gray-700 p-3 rounded text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
            </div>

            {filteredUsers.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredUsers.map(user => (
                        <div key={user.id} className="bg-gray-800 p-4 rounded-lg">
                            <div className="flex justify-between items-start">
                                <div>
                                    <h3 className="font-bold text-lg text-white">{user.username}</h3>
                                    <p className="text-sm text-gray-400">{user.email}</p>
                                    <p className="text-sm text-gray-400">Balance: {formatCurrency(user.wallet_balance)}</p>
                                </div>
                                <span className={`px-2 py-1 text-xs font-semibold rounded-full ${user.status === 'active' ? 'bg-green-500 text-white' : 'bg-gray-600 text-gray-300'}`}>
                                    {user.status}
                                </span>
                            </div>
                            <div className="flex gap-2 mt-4">
                                <button onClick={() => handleToggleBlock(user.id)} className="flex-1 bg-yellow-600 text-white font-bold py-1 text-sm rounded hover:bg-yellow-700">
                                    {user.status === 'active' ? 'Block' : 'Unblock'}
                                </button>
                                <button onClick={() => openConfirmModal(user)} className="flex-1 bg-rose-600 text-white font-bold py-1 text-sm rounded hover:bg-rose-700">
                                    Remove
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                <p className="text-center text-gray-500">No users found.</p>
            )}

            <Modal isOpen={isConfirmModalOpen} onClose={() => setConfirmModalOpen(false)} title="Confirm Removal">
                <div className="text-gray-300">
                    <p>Are you sure you want to remove the user <span className="font-bold text-white">{userToModify?.username}</span>?</p>
                    <p className="text-sm text-yellow-400 mt-2">This action is irreversible and will delete all associated data (tournaments, transactions, chats, etc.).</p>
                    <div className="flex justify-end gap-4 mt-6">
                        <button onClick={() => setConfirmModalOpen(false)} className="px-4 py-2 bg-gray-600 rounded hover:bg-gray-700">Cancel</button>
                        <button onClick={handleRemoveUser} className="px-4 py-2 bg-rose-600 rounded hover:bg-rose-700 font-bold">Confirm Remove</button>
                    </div>
                </div>
            </Modal>
        </div>
    );
};

const AdminDepositRequestsPage: React.FC<{users: User[]; deposits: Deposit[]; setDeposits: React.Dispatch<React.SetStateAction<Deposit[]>>; setUsers: React.Dispatch<React.SetStateAction<User[]>>; setTransactions: React.Dispatch<React.SetStateAction<Transaction[]>>; showNotification: (message: string, type: 'success' | 'error') => void;}> = ({users, deposits, setDeposits, setUsers, setTransactions, showNotification}) => {
    
    const pendingDeposits = deposits.filter(d => d.status === 'Pending');

    const handleApprove = (depositId: number) => {
        const deposit = deposits.find(d => d.id === depositId);
        if (!deposit) return;

        // Add balance to user
        setUsers(prev => prev.map(u => u.id === deposit.user_id ? { ...u, wallet_balance: u.wallet_balance + deposit.amount } : u));
        
        // Add transaction record
        setTransactions(prev => [...prev, {id: Date.now(), user_id: deposit.user_id, amount: deposit.amount, type: 'credit', description: `Deposit via UPI: ${deposit.transaction_id}`, created_at: new Date().toISOString()}])
        
        // Update deposit status
        setDeposits(prev => prev.map(d => d.id === depositId ? { ...d, status: 'Completed' } : d));

        showNotification('Deposit approved!', 'success');
    };

    const handleReject = (depositId: number) => {
        setDeposits(prev => prev.map(d => d.id === depositId ? { ...d, status: 'Rejected' } : d));
        showNotification('Deposit rejected.', 'success');
    };

    const getUser = (userId: number) => users.find(u => u.id === userId);

    return (
        <div>
            <h2 className="text-2xl font-bold mb-4 text-rose-500">Pending Deposit Requests</h2>
            {pendingDeposits.length === 0 ? <p className="text-gray-500">No pending requests.</p> : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {pendingDeposits.map(d => (
                    <div key={d.id} className="bg-gray-800 p-4 rounded-lg">
                        <p><span className="font-semibold text-gray-400">User:</span> {getUser(d.user_id)?.username}</p>
                        <p><span className="font-semibold text-gray-400">Amount:</span> <span className="text-green-400 font-bold">{formatCurrency(d.amount)}</span></p>
                        <p><span className="font-semibold text-gray-400">Txn ID:</span> <span className="font-mono">{d.transaction_id}</span></p>
                        <div className="flex gap-2 mt-4">
                            <button onClick={() => handleApprove(d.id)} className="flex-1 bg-green-600 text-white font-bold py-1 text-sm rounded hover:bg-green-700">Approve</button>
                            <button onClick={() => handleReject(d.id)} className="flex-1 bg-yellow-600 text-white font-bold py-1 text-sm rounded hover:bg-yellow-700">Reject</button>
                        </div>
                    </div>
                ))}
            </div>
            )}
        </div>
    )
}

const AdminWithdrawalRequestsPage: React.FC<{users: User[]; withdrawals: Withdrawal[]; setWithdrawals: React.Dispatch<React.SetStateAction<Withdrawal[]>>; setUsers: React.Dispatch<React.SetStateAction<User[]>>; setTransactions: React.Dispatch<React.SetStateAction<Transaction[]>>; showNotification: (message: string, type: 'success' | 'error') => void;}> = ({users, withdrawals, setWithdrawals, setUsers, setTransactions, showNotification}) => {

    const pendingWithdrawals = withdrawals.filter(w => w.status === 'Pending');
    const getUser = (userId: number) => users.find(u => u.id === userId);
    
    const handleComplete = (withdrawalId: number) => {
        const withdrawal = withdrawals.find(w => w.id === withdrawalId);
        const user = users.find(u => u.id === withdrawal?.user_id);
        if(!withdrawal || !user) return;

        if(user.wallet_balance < withdrawal.amount){
            showNotification(`User has insufficient funds. Request cannot be completed.`, 'error');
            setWithdrawals(prev => prev.map(w => w.id === withdrawalId ? { ...w, status: 'Completed' } : w)); // Mark as completed anyway to remove from queue
            return;
        }

        // Deduct balance from user
        setUsers(prev => prev.map(u => u.id === withdrawal.user_id ? { ...u, wallet_balance: u.wallet_balance - withdrawal.amount } : u));
        
        // Add transaction record
        setTransactions(prev => [...prev, {id: Date.now(), user_id: withdrawal.user_id, amount: withdrawal.amount, type: 'debit', description: `Withdrawal to ${user.upi_id}`, created_at: new Date().toISOString()}])
        
        // Update withdrawal status
        setWithdrawals(prev => prev.map(w => w.id === withdrawalId ? { ...w, status: 'Completed' } : w));
        
        showNotification('Withdrawal marked as complete!', 'success');
    }

     return (
        <div>
            <h2 className="text-2xl font-bold mb-4 text-rose-500">Pending Withdrawal Requests</h2>
            {pendingWithdrawals.length === 0 ? <p className="text-gray-500">No pending requests.</p> : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {pendingWithdrawals.map(w => {
                    const user = getUser(w.user_id);
                    return (
                        <div key={w.id} className="bg-gray-800 p-4 rounded-lg">
                            <p><span className="font-semibold text-gray-400">User:</span> {user?.username}</p>
                            <p><span className="font-semibold text-gray-400">Amount:</span> <span className="text-red-400 font-bold">{formatCurrency(w.amount)}</span></p>
                            <p><span className="font-semibold text-gray-400">UPI ID:</span> <span className="font-mono">{user?.upi_id}</span></p>
                            <button onClick={() => handleComplete(w.id)} className="w-full mt-4 bg-blue-600 text-white font-bold py-2 text-sm rounded hover:bg-blue-700">
                                Mark as Completed
                            </button>
                        </div>
                    )
                })}
            </div>
            )}
        </div>
    )
}

// Fix: Added `aiActiveForUser` to the props to resolve a reference error where it was used without being passed in from the parent component.
const AdminChatsPage: React.FC<{ 
    users: User[]; 
    chatMessages: ChatMessage[]; 
    setChatMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
    typingStatus: Record<string, boolean>;
    setTypingStatus: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
    aiActiveForUser: Record<number, boolean>;
    setAiActiveForUser: React.Dispatch<React.SetStateAction<Record<number, boolean>>>;
    adminKeys: {publicKey: JsonWebKey, privateKey: JsonWebKey} | null;
}> = ({ users, chatMessages, setChatMessages, typingStatus, setTypingStatus, aiActiveForUser, setAiActiveForUser, adminKeys }) => {
    const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
    const [replyMessage, setReplyMessage] = useState('');
    const chatContainerRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const typingTimeoutRef = useRef<number | null>(null);

    const conversations = useMemo(() => {
        const userMap = new Map<number, { user: User; lastMessage: ChatMessage; hasUnread: boolean }>();
        
        chatMessages.forEach(msg => {
            const existing = userMap.get(msg.user_id);
            if (!existing || new Date(msg.timestamp) > new Date(existing.lastMessage.timestamp)) {
                const user = users.find(u => u.id === msg.user_id);
                if (user) {
                     userMap.set(msg.user_id, {
                        user,
                        lastMessage: msg,
                        hasUnread: false // This will be calculated next
                    });
                }
            }
        });

        // Check for unread messages
        userMap.forEach((value, key) => {
            const hasUnread = chatMessages.some(msg => msg.user_id === key && msg.sender === 'user' && !msg.is_read);
            value.hasUnread = hasUnread;
        });
        
        return Array.from(userMap.values()).sort((a, b) => new Date(b.lastMessage.timestamp).getTime() - new Date(a.lastMessage.timestamp).getTime());

    }, [chatMessages, users]);

    const selectedUserMessages = useMemo(() => {
        if (!selectedUserId) return [];
        return chatMessages.filter(m => m.user_id === selectedUserId).sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    }, [chatMessages, selectedUserId]);

     useEffect(() => {
        if (chatContainerRef.current) {
            chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
        }
    }, [selectedUserMessages, typingStatus]);

    const handleSelectConversation = (userId: number) => {
        setSelectedUserId(userId);
        setChatMessages(prev => prev.map(msg => 
            (msg.user_id === userId && msg.sender === 'user' && !msg.is_read) 
                ? { ...msg, is_read: true } 
                : msg
        ));
    };

    const handleAdminTyping = () => {
        if (!selectedUserId) return;
        const typingKey = `admin_${selectedUserId}`;
        setTypingStatus(prev => ({ ...prev, [typingKey]: true }));
        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = window.setTimeout(() => {
            setTypingStatus(prev => ({ ...prev, [typingKey]: false }));
        }, 2000);
    };

    const handleSendReply = async (e: React.FormEvent) => {
        e.preventDefault();
        const selectedUser = users.find(u => u.id === selectedUserId);
        if ((!replyMessage.trim()) || !selectedUserId || !selectedUser?.publicKey) return;
        
        // Disable AI for this user as admin is taking over
        setAiActiveForUser(prev => ({ ...prev, [selectedUserId as number]: false }));

        const encryptedMessage = await cryptoUtils.encryptMessage(replyMessage, selectedUser.publicKey);

        const newReply: ChatMessage = {
            id: Date.now(),
            user_id: selectedUserId,
            sender: 'admin',
            message: encryptedMessage,
            timestamp: new Date().toISOString(),
            is_read: true,
            isEncrypted: true,
        };
        setChatMessages(prev => [...prev, newReply]);
        setReplyMessage('');

        const typingKey = `admin_${selectedUserId}`;
        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
        setTypingStatus(prev => ({ ...prev, [typingKey]: false }));
    };

     const handleSendFile = (file: File) => {
        if (!selectedUserId) return;

        // Disable AI for this user as admin is taking over
        setAiActiveForUser(prev => ({ ...prev, [selectedUserId as number]: false }));
        
        const isImage = file.type.startsWith('image/');
        const reader = new FileReader();
        reader.onload = (e) => {
            const newReply: ChatMessage = {
                id: Date.now(),
                user_id: selectedUserId,
                sender: 'admin',
                message: '',
                timestamp: new Date().toISOString(),
                is_read: true,
                attachment: {
                    name: file.name,
                    url: e.target?.result as string,
                    type: isImage ? 'image' : 'file',
                },
                isEncrypted: false, // File attachments are not encrypted
            };
            setChatMessages(prev => [...prev, newReply]);
        };
        reader.readAsDataURL(file);
    };

    const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            handleSendFile(e.target.files[0]);
        }
    };


    if (selectedUserId) {
        const selectedUser = users.find(u => u.id === selectedUserId);
        const isAiCurrentlyActive = aiActiveForUser[selectedUserId] !== false;
        return (
            <div className="flex flex-col h-full">
                <div className="flex items-center mb-4">
                    <button onClick={() => setSelectedUserId(null)} className="mr-4 text-rose-500"><i className="fas fa-arrow-left"></i></button>
                    <h2 className="text-2xl font-bold text-rose-500">Chat with {selectedUser?.username}</h2>
                </div>
                 <div className="flex-grow flex flex-col bg-gray-800 rounded-lg">
                    <div ref={chatContainerRef} className="flex-grow p-4 space-y-4 overflow-y-auto">
                        {selectedUserMessages.map(msg => (
                            <div key={msg.id} className={`flex items-end gap-2 ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                                 {msg.sender !== 'user' && <i className={`fas ${msg.sender === 'assistant' ? 'fa-robot' : 'fa-user-shield'} text-xl ${msg.sender === 'assistant' ? 'text-sky-400' : 'text-rose-400'} mb-2`}></i>}
                                <div className={`max-w-xs lg:max-w-md px-4 py-2 rounded-xl ${
                                    msg.sender === 'user' ? 'bg-sky-500 text-white' : 
                                    msg.sender === 'admin' ? 'bg-rose-500 text-white' : 
                                    'bg-gray-700 text-gray-200'
                                }`}>
                                    {msg.attachment && (
                                        msg.attachment.type === 'image' ? (
                                            <img src={msg.attachment.url} alt={msg.attachment.name} className="max-w-[200px] rounded-lg mb-2 cursor-pointer" onClick={() => window.open(msg.attachment.url)}/>
                                        ) : (
                                            <div className="bg-gray-600/50 p-2 rounded-lg mb-2 flex items-center">
                                                <i className={`fas fa-file-alt mr-2 ${msg.sender === 'admin' ? 'text-gray-200' : 'text-gray-300'}`}></i>
                                                <span className="text-sm truncate">{msg.attachment.name}</span>
                                            </div>
                                        )
                                    )}
                                    {msg.message && (
                                        msg.isEncrypted && msg.sender === 'user' && adminKeys?.privateKey ?
                                        <EncryptedMessageContent ciphertext={msg.message} privateKey={adminKeys.privateKey} /> :
                                        <p>{msg.message}</p>
                                    )}
                                    <p className="text-xs opacity-70 mt-1 text-right">{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                                </div>
                            </div>
                        ))}
                        {typingStatus[`user_${selectedUserId}`] && (
                             <div className="flex justify-start">
                                <div className="max-w-xs lg:max-w-md px-4 py-2 rounded-xl bg-gray-700 text-gray-200">
                                    <p className="italic text-sm">{selectedUser?.username} is typing...</p>
                                </div>
                            </div>
                        )}
                    </div>
                     <div className="p-4 border-t border-gray-700">
                        <div className="text-center text-xs text-gray-400 mb-2">
                            {isAiCurrentlyActive ? (
                                <>
                                    <i className="fas fa-unlock mr-2"></i>
                                    <span>AI Assistant is Active</span>
                                </>
                            ) : (
                                <>
                                    <i className="fas fa-lock mr-2 text-green-400"></i>
                                    <span className="text-green-400">End-to-end encrypted</span>
                                </>
                            )}
                        </div>
                        <form onSubmit={handleSendReply} className="flex items-center gap-2">
                            <input type="file" ref={fileInputRef} onChange={onFileChange} className="hidden" accept="image/*,application/pdf,.doc,.docx" />
                            <button type="button" onClick={() => fileInputRef.current?.click()} className="text-gray-400 hover:text-rose-400 w-12 h-12 flex-shrink-0 flex items-center justify-center">
                                <i className="fas fa-paperclip"></i>
                            </button>
                            <input type="text" value={replyMessage} onChange={e => {setReplyMessage(e.target.value); handleAdminTyping();}} placeholder="Type your reply..." className="w-full bg-gray-700 p-3 rounded-full text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-rose-500"/>
                            <button type="submit" className="bg-rose-500 text-white rounded-full w-12 h-12 flex-shrink-0 flex items-center justify-center">
                                <i className="fas fa-paper-plane"></i>
                            </button>
                        </form>
                    </div>
                </div>
            </div>
        );
    }
    
    return (
        <div>
            <h2 className="text-2xl font-bold mb-4 text-rose-500">User Chats</h2>
            <div className="space-y-2">
                {conversations.map(convo => (
                    <button key={convo.user.id} onClick={() => handleSelectConversation(convo.user.id)} className="w-full text-left bg-gray-800 p-3 rounded-lg hover:bg-gray-700 transition flex justify-between items-center">
                        <div>
                            <p className="font-bold">{convo.user.username}</p>
                            <p className="text-sm text-gray-400 truncate max-w-[200px]">{convo.lastMessage.sender === 'admin' ? 'You: ' : convo.lastMessage.sender === 'assistant' ? 'AI: ' : ''}{convo.lastMessage.attachment ? `📎 ${convo.lastMessage.attachment.name}` : convo.lastMessage.message}</p>
                        </div>
                        <div className="text-right flex flex-col items-end">
                             {convo.hasUnread && <span className="text-xs bg-rose-500 text-white font-bold px-2 py-0.5 rounded-full mb-1">New</span>}
                            <p className="text-xs text-gray-500">{formatDate(convo.lastMessage.timestamp)}</p>
                        </div>
                    </button>
                ))}
                 {conversations.length === 0 && (
                     <div className="text-center text-gray-500 py-8">
                        <p>No user chats yet.</p>
                    </div>
                 )}
            </div>
        </div>
    )
}
