import React, { useState, useRef, useEffect } from 'react';
import { 
  Camera, 
  Upload, 
  User as UserIcon, 
  History, 
  Info, 
  Leaf, 
  ShieldAlert, 
  ChevronRight, 
  LogOut,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Menu,
  X,
  MessageCircle,
  Send,
  Minimize2,
  Mic,
  MicOff,
  Volume2
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { analyzeSkinImage, SkinAnalysisResult } from './services/geminiService';
import { loadTFModels, detectFace, classifySkinTypeLocal, detectProblemsLocal } from './services/tfService';
import { getChatResponse, ChatMessage } from './services/chatbotService';
import { translations } from './translations';
import { User, Remedy, AnalysisHistory } from './types';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [view, setView] = useState<'home' | 'analyze' | 'history' | 'awareness' | 'login' | 'register' | 'profile' | 'comparison'>('home');
  const [image, setImage] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<SkinAnalysisResult | null>(null);
  const [history, setHistory] = useState<AnalysisHistory[]>([]);
  const [selectedForComparison, setSelectedForComparison] = useState<number[]>([]);
  const [remedies, setRemedies] = useState<Remedy[]>([]);
  const [authForm, setAuthForm] = useState({ username: '', password: '' });
  const [profileForm, setProfileForm] = useState({ username: '', password: '', newPassword: '' });
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [localPrediction, setLocalPrediction] = useState<{ label: string, confidence: number } | null>(null);
  const [localProblems, setLocalProblems] = useState<{ label: string, detected: boolean }[]>([]);
  const [isTFReady, setIsTFReady] = useState(false);
  
  // Chatbot State
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    { role: 'model', text: 'Hi! I\'m DermaBot. How can I help you with your skincare journey today? 🌸' }
  ]);
  const [chatInput, setChatInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const [lang, setLang] = useState<'en' | 'ta'>('en');
  const t = translations;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');

  useEffect(() => {
    if (user) {
      fetchHistory();
    }
    fetchRemedies();
    initTF();
  }, [user]);

  const initTF = async () => {
    try {
      await loadTFModels();
      setIsTFReady(true);
    } catch (e) {
      console.error("TF Load Error", e);
    }
  };

  const fetchHistory = async () => {
    if (!user) return;
    try {
      const res = await fetch(`/api/history/${user.id}`);
      if (res.ok) {
        const data = await res.json();
        setHistory(data);
      }
    } catch (e) {
      console.error("Failed to fetch history");
    }
  };

  const fetchRemedies = async () => {
    try {
      const res = await fetch('/api/remedies');
      if (res.ok) {
        const data = await res.json();
        setRemedies(data);
      }
    } catch (e) {
      console.error("Failed to fetch remedies");
    }
  };

  const handleAuth = async (type: 'login' | 'register') => {
    setError(null);
    try {
      const res = await fetch(`/api/auth/${type}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(authForm)
      });
      const data = await res.json();
      if (res.ok) {
        setUser(data);
        setView('home');
      } else {
        setError(data.error);
      }
    } catch (e) {
      setError("Connection error");
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setImage(reader.result as string);
        setResult(null);
      };
      reader.readAsDataURL(file);
    }
  };

  const startCamera = async () => {
    setIsCameraOpen(true);
    setError(null);
    try {
      const constraints = { 
        video: { 
          facingMode: facingMode,
          width: { ideal: 1280 },
          height: { ideal: 720 }
        } 
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      console.error("Camera access error:", err);
      setError("Could not access camera. Please ensure you have granted permission.");
      setIsCameraOpen(false);
    }
  };

  const toggleCamera = () => {
    stopCamera();
    setFacingMode(prev => prev === 'user' ? 'environment' : 'user');
    setTimeout(startCamera, 100);
  };

  const capturePhoto = () => {
    if (videoRef.current && canvasRef.current) {
      const context = canvasRef.current.getContext('2d');
      if (context) {
        canvasRef.current.width = videoRef.current.videoWidth;
        canvasRef.current.height = videoRef.current.videoHeight;
        context.drawImage(videoRef.current, 0, 0);
        const dataUrl = canvasRef.current.toDataURL('image/jpeg');
        setImage(dataUrl);
        stopCamera();
      }
    }
  };

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const tracks = (videoRef.current.srcObject as MediaStream).getTracks();
      tracks.forEach(track => track.stop());
    }
    setIsCameraOpen(false);
  };

  const performAnalysis = async () => {
    if (!image) return;
    setIsAnalyzing(true);
    setError(null);
    setLocalPrediction(null);
    
    try {
      // 1. Create a temporary image element for TF processing
      const img = new Image();
      img.src = image;
      await new Promise((resolve) => (img.onload = resolve));

      // 2. Local Face Detection (TensorFlow BlazeFace)
      const faces = await detectFace(img);
      if (faces.length === 0) {
        setError("No face detected. Please ensure your face is clearly visible.");
        setIsAnalyzing(false);
        return;
      }

      // 3. Local Skin Classification (TensorFlow CNN)
      const localResult = await classifySkinTypeLocal(img);
      setLocalPrediction({
        label: localResult.label,
        confidence: localResult.confidence
      });

      // 4. Local Problem Detection (TensorFlow Multi-label)
      const localProbResults = await detectProblemsLocal(img);
      setLocalProblems(localProbResults.map(p => ({ label: p.label, detected: p.detected })));

      // 5. Advanced AI Analysis (Gemini)
      const analysis = await analyzeSkinImage(image);
      setResult(analysis);
      
      if (user) {
        await fetch('/api/history', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: user.id,
            skinType: analysis.skinType,
            problems: analysis.problems.join(', '),
            remedyId: null,
            confidence: analysis.confidence,
            image: image
          })
        });
        fetchHistory();
      }
    } catch (e) {
      setError("Analysis failed. Please try again.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const logout = () => {
    setUser(null);
    setView('home');
  };

  const updateProfile = async () => {
    if (!user) return;
    setError(null);
    setSuccessMessage(null);
    try {
      const res = await fetch(`/api/users/${user.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: profileForm.username,
          password: profileForm.newPassword || undefined
        })
      });
      const data = await res.json();
      if (res.ok) {
        setUser({ ...user, username: data.username });
        setSuccessMessage(t[lang].profileUpdated);
        setProfileForm(prev => ({ ...prev, newPassword: '' }));
      } else {
        setError(data.error);
      }
    } catch (e) {
      setError("Connection error");
    }
  };

  const toggleListening = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Speech recognition is not supported in this browser.");
      return;
    }

    if (isListening) {
      setIsListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = lang === 'ta' ? 'ta-IN' : 'en-US';
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      setChatInput(prev => prev + (prev ? ' ' : '') + transcript);
      setIsListening(false);
    };

    recognition.onerror = (event: any) => {
      console.error("Speech recognition error", event.error);
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognition.start();
  };

  const speak = (text: string) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === 'ta' ? 'ta-IN' : 'en-US';
    window.speechSynthesis.speak(utterance);
  };

  const toggleComparisonSelection = (id: number) => {
    setSelectedForComparison(prev => {
      if (prev.includes(id)) return prev.filter(i => i !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!chatInput.trim() || isTyping) return;

    const userMessage = chatInput.trim();
    setChatInput('');
    setChatMessages(prev => [...prev, { role: 'user', text: userMessage }]);
    setIsTyping(true);

    try {
      const response = await getChatResponse(userMessage, chatMessages, lang);
      setChatMessages(prev => [...prev, { role: 'model', text: response || 'I am sorry, I could not process that.' }]);
    } catch (err) {
      setChatMessages(prev => [...prev, { role: 'model', text: 'Oops! I am having trouble connecting. Please try again later.' }]);
    } finally {
      setIsTyping(false);
    }
  };

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, isChatOpen]);

  useEffect(() => {
    if (user) {
      setProfileForm({ username: user.username, password: '', newPassword: '' });
    }
  }, [user, view]);

  return (
    <div className="min-h-screen bg-[#FFF5F7] text-[#2D2D2D] font-sans">
      {/* Navigation */}
      <nav className="sticky top-0 z-50 bg-white/80 backdrop-blur-md border-b border-[#E5E5E5] px-4 sm:px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2 cursor-pointer" onClick={() => { setView('home'); setIsMenuOpen(false); }}>
            <div className="w-10 h-10 bg-rose-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-rose-200">
              <Leaf size={24} />
            </div>
            <span className="text-xl font-bold tracking-tight text-rose-900">DermaNature AI</span>
          </div>
          
          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-[#666]">
            <button onClick={() => setView('home')} className={`hover:text-rose-600 transition-colors ${view === 'home' ? 'text-rose-600' : ''}`}>{t[lang].home}</button>
            <button onClick={() => setView('analyze')} className={`hover:text-rose-600 transition-colors ${view === 'analyze' ? 'text-rose-600' : ''}`}>{t[lang].analyze}</button>
            <button onClick={() => setView('awareness')} className={`hover:text-rose-600 transition-colors ${view === 'awareness' ? 'text-rose-600' : ''}`}>{t[lang].awareness}</button>
            {user && <button onClick={() => setView('history')} className={`hover:text-rose-600 transition-colors ${view === 'history' ? 'text-rose-600' : ''}`}>{t[lang].history}</button>}
          </div>

          <div className="flex items-center gap-2 sm:gap-4">
            <button 
              onClick={() => setLang(lang === 'en' ? 'ta' : 'en')}
              className="px-3 py-1.5 bg-rose-50 text-rose-700 rounded-lg text-xs font-bold hover:bg-rose-100 transition-colors"
            >
              {t[lang].switchLang}
            </button>

            <div className="hidden sm:flex items-center gap-4">
              {user ? (
                <div className="flex items-center gap-4">
                  <button 
                    onClick={() => setView('profile')}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-full border transition-all ${view === 'profile' ? 'bg-rose-600 border-rose-600 text-white' : 'bg-rose-50 border-rose-100 text-rose-800 hover:bg-rose-100'}`}
                  >
                    <UserIcon size={16} className={view === 'profile' ? 'text-white' : 'text-rose-600'} />
                    <span className="text-sm font-semibold">{user.username}</span>
                  </button>
                  <button onClick={logout} className="p-2 hover:bg-red-50 rounded-full text-red-500 transition-colors">
                    <LogOut size={20} />
                  </button>
                </div>
              ) : (
                <button 
                  onClick={() => setView('login')}
                  className="px-5 py-2 bg-rose-600 text-white rounded-full text-sm font-semibold hover:bg-rose-700 transition-all shadow-md hover:shadow-lg"
                >
                  {t[lang].signIn}
                </button>
              )}
            </div>
            
            <button 
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="p-2 md:hidden text-rose-900 hover:bg-rose-50 rounded-xl transition-colors"
            >
              {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
            </button>
          </div>
        </div>

        {/* Mobile Menu */}
        <AnimatePresence>
          {isMenuOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="md:hidden overflow-hidden bg-white border-t border-[#F0F0F0] mt-4 -mx-4 px-4 py-6 space-y-4"
            >
              <div className="flex flex-col gap-4">
                <button onClick={() => { setView('home'); setIsMenuOpen(false); }} className={`text-left px-4 py-3 rounded-xl font-medium ${view === 'home' ? 'bg-rose-50 text-rose-600' : 'text-[#666]'}`}>{t[lang].home}</button>
                <button onClick={() => { setView('analyze'); setIsMenuOpen(false); }} className={`text-left px-4 py-3 rounded-xl font-medium ${view === 'analyze' ? 'bg-rose-50 text-rose-600' : 'text-[#666]'}`}>{t[lang].analyze}</button>
                <button onClick={() => { setView('awareness'); setIsMenuOpen(false); }} className={`text-left px-4 py-3 rounded-xl font-medium ${view === 'awareness' ? 'bg-rose-50 text-rose-600' : 'text-[#666]'}`}>{t[lang].awareness}</button>
                {user && <button onClick={() => { setView('history'); setIsMenuOpen(false); }} className={`text-left px-4 py-3 rounded-xl font-medium ${view === 'history' ? 'bg-rose-50 text-rose-600' : 'text-[#666]'}`}>{t[lang].history}</button>}
                
                <div className="pt-4 border-t border-[#F0F0F0]">
                  {user ? (
                    <div className="space-y-4">
                      <button 
                        onClick={() => { setView('profile'); setIsMenuOpen(false); }}
                        className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium ${view === 'profile' ? 'bg-rose-50 text-rose-600' : 'text-[#666]'}`}
                      >
                        <UserIcon size={18} className="text-rose-600" />
                        <span className="font-semibold">{user.username}</span>
                      </button>
                      <button onClick={() => { logout(); setIsMenuOpen(false); }} className="w-full text-left px-4 py-3 text-red-500 font-medium hover:bg-red-50 rounded-xl transition-colors">
                        Sign Out
                      </button>
                    </div>
                  ) : (
                    <button 
                      onClick={() => { setView('login'); setIsMenuOpen(false); }}
                      className="w-full py-4 bg-rose-600 text-white rounded-xl font-bold shadow-lg"
                    >
                      {t[lang].signIn}
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <AnimatePresence mode="wait">
          {view === 'home' && (
            <motion.div 
              key="home"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-20"
            >
              {/* Hero Section */}
              <section className="grid md:grid-cols-2 gap-12 items-center">
                <div className="space-y-8">
                  <div className="inline-flex items-center gap-2 px-4 py-2 bg-rose-50 text-rose-700 rounded-full text-xs font-bold uppercase tracking-wider">
                    <Sparkles size={14} />
                    AI-Powered Natural Skincare
                  </div>
                  <h1 className="text-4xl sm:text-6xl md:text-7xl font-bold text-rose-950 leading-[1.1] tracking-tight">
                    {t[lang].heroTitle.split('.').map((part, i) => i === 0 ? <React.Fragment key={i}>{part}<br /></React.Fragment> : null)}
                  </h1>
                  <p className="text-lg text-[#666] max-w-lg leading-relaxed">
                    {t[lang].heroSubtitle}
                  </p>
                  <div className="flex flex-wrap gap-4">
                    <button 
                      onClick={() => setView('analyze')}
                      className="px-8 py-4 bg-rose-600 text-white rounded-2xl font-bold hover:bg-rose-700 transition-all shadow-xl shadow-rose-200 flex items-center gap-2 group"
                    >
                      {t[lang].startAnalysis}
                      <ChevronRight size={20} className="group-hover:translate-x-1 transition-transform" />
                    </button>
                    <button 
                      onClick={() => setView('awareness')}
                      className="px-8 py-4 bg-white border-2 border-rose-100 text-rose-700 rounded-2xl font-bold hover:bg-rose-50 transition-all"
                    >
                      {t[lang].learnMore}
                    </button>
                  </div>
                </div>
                <div className="relative">
                  <div className="aspect-square rounded-[3rem] overflow-hidden shadow-2xl rotate-3 relative z-10">
                    <img 
                      src="https://images.unsplash.com/photo-1594465919760-441fe5908ab0?q=80&w=800&h=800&auto=format&fit=crop" 
                      alt="Natural Beauty" 
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  
                  {/* Decorative nature elements */}
                  <div className="absolute -top-10 -right-10 w-32 h-32 rounded-2xl overflow-hidden shadow-lg -rotate-12 z-20 border-4 border-white">
                    <img 
                      src="https://images.unsplash.com/photo-1610832958506-aa56368176cf?q=80&w=300&h=300&auto=format&fit=crop" 
                      alt="Fresh Fruits" 
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  
                  <div className="absolute -bottom-10 -right-4 w-40 h-40 rounded-[2rem] overflow-hidden shadow-xl rotate-6 z-20 border-4 border-white">
                    <img 
                      src="https://images.unsplash.com/photo-1512621776951-a57141f2eefd?q=80&w=400&h=400&auto=format&fit=crop" 
                      alt="Fresh Vegetables" 
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </div>

                  <div className="absolute -bottom-6 -left-10 bg-white p-6 rounded-3xl shadow-xl border border-rose-50 max-w-[240px] -rotate-3 z-30">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-8 h-8 bg-rose-100 rounded-full flex items-center justify-center text-rose-600">
                        <CheckCircle2 size={18} />
                      </div>
                      <span className="font-bold text-sm">{t[lang].natural}</span>
                    </div>
                    <p className="text-xs text-[#888]">{t[lang].naturalDesc}</p>
                  </div>
                </div>
              </section>

              {/* Features Grid */}
              <section className="grid md:grid-cols-3 gap-8">
                {[
                  { icon: <Camera />, title: t[lang].aiAnalysis, desc: t[lang].aiAnalysisDesc },
                  { icon: <Leaf />, title: t[lang].naturalRemedies, desc: t[lang].naturalRemediesDesc },
                  { icon: <ShieldAlert />, title: t[lang].chemicalAwareness, desc: t[lang].chemicalAwarenessDesc }
                ].map((f, i) => (
                  <div key={i} className="p-8 bg-white rounded-[2rem] border border-[#F0F0F0] hover:border-rose-200 transition-all hover:shadow-xl group">
                    <div className="w-14 h-14 bg-rose-50 rounded-2xl flex items-center justify-center text-rose-600 mb-6 group-hover:scale-110 transition-transform">
                      {f.icon}
                    </div>
                    <h3 className="text-xl font-bold mb-3">{f.title}</h3>
                    <p className="text-[#888] text-sm leading-relaxed">{f.desc}</p>
                  </div>
                ))}
              </section>
            </motion.div>
          )}

          {view === 'analyze' && (
            <motion.div 
              key="analyze"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="max-w-4xl mx-auto"
            >
              <div className="bg-white rounded-[2rem] sm:rounded-[3rem] shadow-2xl overflow-hidden border border-[#F0F0F0]">
                <div className="p-6 sm:p-12 text-center space-y-4 border-b border-[#F5F5F5]">
                  <h2 className="text-2xl sm:text-4xl font-bold text-rose-950">{t[lang].skinAnalysis}</h2>
                  <p className="text-sm sm:text-base text-[#888]">{t[lang].uploadPhoto.includes('Upload') ? 'Upload a clear photo of your face for the best results.' : 'சிறந்த முடிவுகளுக்கு உங்கள் முகத்தின் தெளிவான புகைப்படத்தைப் பதிவேற்றவும்.'}</p>
                </div>

                <div className="p-6 sm:p-12">
                  {!image && !isCameraOpen ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                      <button 
                        onClick={() => fileInputRef.current?.click()}
                        className="flex flex-col items-center justify-center gap-4 p-8 sm:p-12 border-2 border-dashed border-rose-100 rounded-[2rem] hover:bg-rose-50 transition-all group"
                      >
                        <div className="w-12 h-12 sm:w-16 sm:h-16 bg-rose-100 rounded-full flex items-center justify-center text-rose-600 group-hover:scale-110 transition-transform">
                          <Upload size={24} />
                        </div>
                        <span className="font-bold text-rose-800">{t[lang].uploadPhoto}</span>
                        <input 
                          type="file" 
                          ref={fileInputRef} 
                          className="hidden" 
                          accept="image/*" 
                          onChange={handleFileUpload}
                        />
                      </button>
                      <button 
                        onClick={startCamera}
                        className="flex flex-col items-center justify-center gap-4 p-8 sm:p-12 border-2 border-dashed border-rose-100 rounded-[2rem] hover:bg-rose-50 transition-all group"
                      >
                        <div className="w-12 h-12 sm:w-16 sm:h-16 bg-rose-100 rounded-full flex items-center justify-center text-rose-600 group-hover:scale-110 transition-transform">
                          <Camera size={24} />
                        </div>
                        <span className="font-bold text-rose-800">{t[lang].useCamera}</span>
                      </button>
                    </div>
                  ) : isCameraOpen ? (
                    <div className="space-y-6">
                      <div className="relative aspect-video bg-black rounded-[2rem] overflow-hidden shadow-2xl">
                        <video 
                          ref={videoRef} 
                          autoPlay 
                          playsInline 
                          className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`} 
                        />
                        <canvas ref={canvasRef} className="hidden" />
                        
                        <div className="absolute bottom-6 left-0 right-0 flex justify-center gap-4 px-6">
                          <button 
                            onClick={capturePhoto} 
                            className="w-16 h-16 bg-white rounded-full flex items-center justify-center shadow-xl hover:scale-110 active:scale-95 transition-transform border-4 border-rose-100"
                            title={t[lang].capture}
                          >
                            <div className="w-12 h-12 bg-rose-600 rounded-full" />
                          </button>
                        </div>

                        <button 
                          onClick={toggleCamera}
                          className="absolute top-6 right-6 p-3 bg-black/40 backdrop-blur-md text-white rounded-full hover:bg-black/60 transition-colors"
                          title="Switch Camera"
                        >
                          <Sparkles size={20} />
                        </button>
                      </div>
                      <div className="flex justify-center">
                        <button 
                          onClick={stopCamera} 
                          className="px-8 py-3 bg-red-50 text-red-600 rounded-full font-bold hover:bg-red-100 transition-colors"
                        >
                          {t[lang].cancel}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-8">
                      <div className="relative aspect-square max-w-md mx-auto rounded-[2rem] overflow-hidden shadow-xl">
                        <img src={image} alt="Preview" className="w-full h-full object-cover" />
                        <button 
                          onClick={() => setImage(null)}
                          className="absolute top-4 right-4 p-2 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors"
                        >
                          <AlertCircle size={20} />
                        </button>
                      </div>
                      
                      {!result && (
                        <div className="flex flex-col items-center gap-4">
                          <button 
                            onClick={performAnalysis}
                            disabled={isAnalyzing}
                            className="px-12 py-4 bg-rose-600 text-white rounded-2xl font-bold shadow-xl shadow-rose-200 disabled:opacity-50 flex items-center gap-3"
                          >
                            {isAnalyzing ? <Loader2 className="animate-spin" /> : <Sparkles />}
                            {isAnalyzing ? t[lang].analyzing : t[lang].analyzeNow}
                          </button>
                          {error && <p className="text-red-500 text-sm font-medium">{error}</p>}
                        </div>
                      )}
                    </div>
                  )}

                  {result && (
                    <motion.div 
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="mt-12 space-y-12"
                    >
                      {/* Technical Model Info (Project Requirement) */}
                      <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 bg-orange-500 rounded-lg flex items-center justify-center text-white">
                            <Info size={18} />
                          </div>
                          <div>
                            <p className="text-xs font-bold text-slate-500 uppercase">Local CNN Prediction (TF.js)</p>
                            <p className="text-sm font-bold text-slate-900">
                              {localPrediction ? `${localPrediction.label} (${(localPrediction.confidence * 100).toFixed(1)}%)` : 'Processing...'}
                            </p>
                            {localProblems.length > 0 && (
                              <p className="text-[10px] text-slate-500 mt-1">
                                Problems: {localProblems.filter(p => p.detected).map(p => p.label).join(', ') || 'None detected'}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono text-right hidden sm:block">
                          Architecture: Conv2D(16) &rarr; MaxPool &rarr; Conv2D(32) &rarr; Dense(64) &rarr; Softmax(4)
                        </div>
                      </div>

                      <div className="grid md:grid-cols-2 gap-8">
                        <div className="p-8 bg-rose-50 rounded-[2rem] border border-rose-100">
                          <h3 className="text-xs font-bold text-rose-600 uppercase tracking-widest mb-4">{t[lang].analysisResult}</h3>
                          <div className="space-y-4">
                            <div>
                              <p className="text-sm text-rose-800/60 mb-1">{t[lang].skinType}</p>
                              <div className="flex items-end gap-3">
                                <p className="text-3xl font-bold text-rose-950">{result.skinType}</p>
                                <div className="mb-1 px-2 py-0.5 bg-rose-100 rounded text-[10px] font-bold text-rose-700 border border-rose-200">
                                  {t[lang].confidenceScore}: {(result.confidence * 100).toFixed(0)}%
                                </div>
                              </div>
                            </div>
                            <div>
                              <p className="text-sm text-rose-800/60 mb-1">{t[lang].detectedIssues}</p>
                              <div className="flex flex-wrap gap-2">
                                {result.problems.map((p, i) => (
                                  <span key={i} className="px-3 py-1 bg-white border border-rose-200 rounded-full text-xs font-bold text-rose-700">{p}</span>
                                ))}
                              </div>
                            </div>
                            <div className="pt-4 border-t border-rose-100">
                              <p className="text-sm text-rose-950 leading-relaxed italic">"{result.explanation}"</p>
                            </div>
                          </div>
                        </div>

                        <div className="p-8 bg-white rounded-[2rem] border border-[#F0F0F0] shadow-sm">
                          <h3 className="text-xs font-bold text-rose-600 uppercase tracking-widest mb-4">{t[lang].recommendedRemedy}</h3>
                          <div className="space-y-4">
                            <h4 className="text-xl font-bold text-rose-950">{result.suggestedRemedy.name}</h4>
                            <div>
                              <p className="text-xs font-bold text-[#AAA] uppercase tracking-wider mb-1">{t[lang].ingredients}</p>
                              <p className="text-sm text-[#666]">{result.suggestedRemedy.ingredients}</p>
                            </div>
                            <div>
                              <p className="text-xs font-bold text-[#AAA] uppercase tracking-wider mb-1">{t[lang].instructions}</p>
                              <p className="text-sm text-[#666] leading-relaxed">{result.suggestedRemedy.instructions}</p>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex justify-center gap-4">
                        <button 
                          onClick={() => { setImage(null); setResult(null); }}
                          className="px-8 py-3 bg-rose-50 text-rose-700 rounded-full font-bold hover:bg-rose-100 transition-colors"
                        >
                          {t[lang].newAnalysis}
                        </button>
                        <button 
                          onClick={() => setView('awareness')}
                          className="px-8 py-3 bg-white border border-rose-200 text-rose-700 rounded-full font-bold hover:bg-rose-50 transition-colors"
                        >
                          {t[lang].whyNatural}
                        </button>
                      </div>
                    </motion.div>
                  )}
                </div>
              </div>
            </motion.div>
          )}

          {view === 'awareness' && (
            <motion.div 
              key="awareness"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-16"
            >
              <div className="text-center max-w-2xl mx-auto space-y-4">
                <h2 className="text-3xl sm:text-5xl font-bold text-rose-950">{t[lang].natureVsChemicals}</h2>
                <p className="text-base sm:text-lg text-[#666]">{t[lang].natureVsChemicalsSubtitle}</p>
              </div>

              <div className="grid md:grid-cols-2 gap-12">
                <div className="space-y-8">
                  <h3 className="text-2xl font-bold flex items-center gap-3 text-red-600">
                    <ShieldAlert /> {t[lang].hiddenDangers}
                  </h3>
                  <div className="aspect-video rounded-[2rem] overflow-hidden shadow-lg border border-red-100">
                    <img 
                      src="https://images.unsplash.com/photo-1556229010-6c3f2c9ca5f8?q=80&w=800&auto=format&fit=crop" 
                      alt="Chemical Cosmetics" 
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <div className="space-y-6">
                    {[
                      { title: "Parabens", desc: lang === 'en' ? "Used as preservatives, they can mimic estrogen and disrupt hormonal balance." : "பாதுகாப்புப் பொருட்களாகப் பயன்படுத்தப்படுகின்றன, அவை ஈஸ்ட்ரோஜனைப் பிரதிபலிக்கும் மற்றும் ஹார்மோன் சமநிலையை சீர்குலைக்கும்." },
                      { title: "Sulfates (SLS/SLES)", desc: lang === 'en' ? "Harsh detergents that strip skin of natural oils, causing irritation and dryness." : "சருமத்தில் உள்ள இயற்கை எண்ணெய்களை அகற்றும் கடுமையான சவர்க்காரம், எரிச்சல் மற்றும் வறட்சியை ஏற்படுத்துகிறது." },
                      { title: "Synthetic Fragrances", desc: lang === 'en' ? "Often contain phthalates, which are linked to allergies and respiratory issues." : "பெரும்பாலும் பிதாலேட்டுகளைக் கொண்டிருக்கின்றன, அவை ஒவ்வாமை மற்றும் சுவாசப் பிரச்சினைகளுடன் தொடர்புடையவை." },
                      { title: "Formaldehyde", desc: lang === 'en' ? "A known carcinogen used in some preservatives to prevent bacterial growth." : "பாக்டீரியா வளர்ச்சியைத் தடுக்க சில பாதுகாப்புப் பொருட்களில் பயன்படுத்தப்படும் அறியப்பட்ட புற்றுநோயை உண்டாக்கும் பொருள்." }
                    ].map((item, i) => (
                      <div key={i} className="p-6 bg-red-50 rounded-2xl border border-red-100">
                        <h4 className="font-bold text-red-900 mb-1">{item.title}</h4>
                        <p className="text-sm text-red-700/80">{item.desc}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-8">
                  <h3 className="text-2xl font-bold flex items-center gap-3 text-rose-600">
                    <Leaf /> {t[lang].naturalAdvantage}
                  </h3>
                  <div className="aspect-video rounded-[2rem] overflow-hidden shadow-lg border border-rose-100">
                    <img 
                      src="https://images.unsplash.com/photo-1540555700478-4be289fbecef?q=80&w=800&auto=format&fit=crop" 
                      alt="Natural Ingredients" 
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <div className="space-y-6">
                    {[
                      { title: "Bio-Compatibility", desc: lang === 'en' ? "Natural ingredients share similar structures with our skin cells, allowing better absorption." : "இயற்கையான பொருட்கள் நமது சரும செல்களுடன் ஒத்த அமைப்புகளைப் பகிர்ந்து கொள்கின்றன, இது சிறந்த உறிஞ்சுதலை அனுமதிக்கிறது." },
                      { title: "Rich in Antioxidants", desc: lang === 'en' ? "Fruits and herbs are packed with vitamins that fight free radicals and aging." : "பழங்கள் மற்றும் மூலிகைகள் வைட்டமின்கள் நிறைந்தவை, அவை வயதான அறிகுறிகளை எதிர்க்கின்றன." },
                      { title: "No Side Effects", desc: lang === 'en' ? "Pure ingredients rarely cause the long-term damage associated with synthetic chemicals." : "தூய்மையான பொருட்கள் செயற்கை ரசாயனங்களுடன் தொடர்புடைய நீண்டகால சேதத்தை அரிதாகவே ஏற்படுத்துகின்றன." },
                      { title: "Sustainable & Ethical", desc: lang === 'en' ? "Better for the planet and usually cruelty-free by nature." : "பூமிக்கு சிறந்தது மற்றும் பொதுவாக இயற்கையாகவே கொடுமையற்றது." }
                    ].map((item, i) => (
                      <div key={i} className="p-6 bg-rose-50 rounded-2xl border border-rose-100">
                        <h4 className="font-bold text-rose-900 mb-1">{item.title}</h4>
                        <p className="text-sm text-rose-700/80">{item.desc}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="relative bg-rose-900 text-white p-8 sm:p-12 rounded-[2rem] sm:rounded-[3rem] text-center space-y-6 overflow-hidden">
                <div className="absolute inset-0 opacity-20">
                  <img 
                    src="https://picsum.photos/seed/forest/1200/600" 
                    alt="Nature Background" 
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="relative z-10 space-y-6">
                  <h3 className="text-2xl sm:text-3xl font-bold">{t[lang].readyToSwitch}</h3>
                  <p className="text-sm sm:text-base text-rose-100/80 max-w-xl mx-auto">{t[lang].readyToSwitchDesc}</p>
                  <button 
                    onClick={() => setView('analyze')}
                    className="px-10 py-4 bg-white text-rose-900 rounded-2xl font-bold hover:bg-rose-50 transition-all shadow-xl"
                  >
                    {t[lang].analyzeNow}
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          {view === 'history' && (
            <motion.div 
              key="history"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="space-y-8"
            >
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="text-3xl sm:text-4xl font-bold text-rose-950">{t[lang].historyTitle}</h2>
                  <p className="text-sm text-[#888]">{t[lang].selectToCompare}</p>
                </div>
                <div className="flex items-center gap-4">
                  {selectedForComparison.length === 2 && (
                    <button 
                      onClick={() => setView('comparison')}
                      className="px-6 py-2 bg-rose-600 text-white rounded-xl font-bold hover:bg-rose-700 transition-all shadow-lg shadow-rose-100 flex items-center gap-2"
                    >
                      <Sparkles size={16} />
                      {t[lang].compare}
                    </button>
                  )}
                  <div className="flex items-center gap-2 text-sm text-[#888]">
                    <History size={16} />
                    <span>{lang === 'en' ? 'Tracking your skin\'s progress' : 'உங்கள் சருமத்தின் முன்னேற்றத்தைக் கண்காணித்தல்'}</span>
                  </div>
                </div>
              </div>

              {history.length === 0 ? (
                <div className="text-center py-20 bg-white rounded-[2rem] border border-dashed border-[#E5E5E5]">
                  <p className="text-[#888]">{t[lang].noHistory}</p>
                  <button onClick={() => setView('analyze')} className="mt-4 text-rose-600 font-bold hover:underline">{t[lang].analyzeNow}</button>
                </div>
              ) : (
                <div className="grid gap-4">
                  {history.map((item) => (
                    <div 
                      key={item.id} 
                      onClick={() => toggleComparisonSelection(item.id)}
                      className={`bg-white p-4 sm:p-6 rounded-2xl border transition-all cursor-pointer flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 group ${
                        selectedForComparison.includes(item.id) 
                          ? 'border-rose-500 ring-2 ring-rose-500/20 shadow-lg' 
                          : 'border-[#F0F0F0] hover:border-rose-200'
                      }`}
                    >
                      <div className="flex items-center gap-4 sm:gap-6">
                        <div className={`w-10 h-10 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center font-bold transition-colors ${
                          selectedForComparison.includes(item.id) ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-600'
                        }`}>
                          {item.skin_type[0]}
                        </div>
                        <div>
                          <h4 className="font-bold text-rose-950">{item.skin_type} Skin</h4>
                          <p className="text-[10px] sm:text-xs text-[#AAA]">
                            {new Date(item.created_at).toLocaleDateString()} • {new Date(item.created_at).toLocaleTimeString()}
                            {item.confidence !== null && item.confidence !== undefined && (
                              <span className="ml-2 text-rose-600 font-bold">
                                • {(item.confidence * 100).toFixed(0)}% {t[lang].confidenceScore}
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                      <div className="sm:text-right w-full sm:w-auto flex items-center justify-between sm:block">
                        <div>
                          <p className="text-sm font-medium text-rose-700">{item.problems || 'No issues detected'}</p>
                          <p className="text-[10px] sm:text-xs text-[#AAA]">Remedy: {item.remedy_name || 'Generic'}</p>
                        </div>
                        {selectedForComparison.includes(item.id) && (
                          <div className="sm:hidden w-6 h-6 bg-rose-600 rounded-full flex items-center justify-center text-white">
                            <CheckCircle2 size={14} />
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          )}

          {view === 'comparison' && (
            <motion.div 
              key="comparison"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="space-y-8"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-3xl font-bold text-rose-950">{t[lang].comparison}</h2>
                <button 
                  onClick={() => setView('history')}
                  className="px-6 py-2 bg-white border border-[#E5E5E5] rounded-xl font-bold hover:bg-rose-50 transition-all"
                >
                  {t[lang].cancel}
                </button>
              </div>

              <div className="grid md:grid-cols-2 gap-8">
                {selectedForComparison.map((id, index) => {
                  const item = history.find(h => h.id === id);
                  if (!item) return null;
                  return (
                    <div key={id} className="bg-white rounded-[2.5rem] overflow-hidden border border-[#F0F0F0] shadow-xl">
                      <div className="p-4 bg-rose-600 text-white text-center font-bold text-sm uppercase tracking-widest">
                        {index === 0 ? t[lang].before : t[lang].after}
                      </div>
                      <div className="aspect-square bg-[#F9F9F9] relative">
                        {item.image ? (
                          <img src={item.image} alt="Skin" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#CCC]">
                            <Camera size={48} />
                          </div>
                        )}
                      </div>
                      <div className="p-8 space-y-4">
                        <div className="flex justify-between items-end">
                          <div>
                            <p className="text-xs font-bold text-[#AAA] uppercase tracking-wider mb-1">{t[lang].skinType}</p>
                            <p className="text-2xl font-bold text-rose-950">{item.skin_type}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-xs font-bold text-[#AAA] uppercase tracking-wider mb-1">{t[lang].confidenceScore}</p>
                            <p className="text-lg font-bold text-rose-600">{(item.confidence * 100).toFixed(0)}%</p>
                          </div>
                        </div>
                        <div>
                          <p className="text-xs font-bold text-[#AAA] uppercase tracking-wider mb-1">{t[lang].detectedIssues}</p>
                          <p className="text-sm font-medium text-rose-800">{item.problems || 'None'}</p>
                        </div>
                        <div className="pt-4 border-t border-[#F5F5F5] flex justify-between items-center">
                          <p className="text-xs text-[#AAA]">{new Date(item.created_at).toLocaleDateString()}</p>
                          <p className="text-xs text-[#AAA]">{new Date(item.created_at).toLocaleTimeString()}</p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}

          {view === 'profile' && user && (
            <motion.div 
              key="profile"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="max-w-md mx-auto"
            >
              <div className="bg-white p-10 rounded-[2.5rem] shadow-2xl border border-[#F0F0F0] space-y-8">
                <div className="text-center space-y-2">
                  <h2 className="text-3xl font-bold text-rose-950">{t[lang].profile}</h2>
                  <p className="text-[#888] text-sm">{t[lang].editProfile}</p>
                </div>

                <div className="space-y-4">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-[#AAA] uppercase tracking-wider ml-1">{t[lang].username}</label>
                    <input 
                      type="text" 
                      className="w-full px-5 py-3 bg-[#F9F9F9] border border-[#EEEEEE] rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all"
                      value={profileForm.username}
                      onChange={(e) => setProfileForm({ ...profileForm, username: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-[#AAA] uppercase tracking-wider ml-1">{t[lang].newPassword} ({lang === 'en' ? 'Optional' : 'விருப்பமானது'})</label>
                    <input 
                      type="password" 
                      className="w-full px-5 py-3 bg-[#F9F9F9] border border-[#EEEEEE] rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all"
                      placeholder={lang === 'en' ? 'Leave blank to keep current' : 'தற்போதையதை வைத்திருக்க காலியாக விடவும்'}
                      value={profileForm.newPassword}
                      onChange={(e) => setProfileForm({ ...profileForm, newPassword: e.target.value })}
                    />
                  </div>
                </div>

                {error && <p className="text-red-500 text-xs font-medium text-center">{error}</p>}
                {successMessage && <p className="text-rose-500 text-xs font-medium text-center">{successMessage}</p>}

                <button 
                  onClick={updateProfile}
                  className="w-full py-4 bg-rose-600 text-white rounded-xl font-bold shadow-lg shadow-rose-100 hover:bg-rose-700 transition-all"
                >
                  {t[lang].saveChanges}
                </button>

                <button 
                  onClick={() => setView('home')}
                  className="w-full py-3 text-[#666] font-medium hover:text-rose-600 transition-colors"
                >
                  {t[lang].cancel}
                </button>
              </div>
            </motion.div>
          )}

          {(view === 'login' || view === 'register') && (
            <motion.div 
              key="auth"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="max-w-md mx-auto"
            >
              <div className="bg-white p-10 rounded-[2.5rem] shadow-2xl border border-[#F0F0F0] space-y-8">
                <div className="text-center space-y-2">
                  <h2 className="text-3xl font-bold text-rose-950">{view === 'login' ? t[lang].welcomeBack : t[lang].createAccount}</h2>
                  <p className="text-[#888] text-sm">{view === 'login' ? (lang === 'en' ? 'Sign in to track your skin history' : 'உங்கள் சரும வரலாற்றைக் கண்காணிக்க உள்நுழைக') : (lang === 'en' ? 'Join our natural skincare community' : 'எங்கள் இயற்கை சரும பராமரிப்பு சமூகத்தில் சேருங்கள்')}</p>
                </div>

                <div className="space-y-4">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-[#AAA] uppercase tracking-wider ml-1">{t[lang].username}</label>
                    <input 
                      type="text" 
                      className="w-full px-5 py-3 bg-[#F9F9F9] border border-[#EEEEEE] rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all"
                      placeholder={lang === 'en' ? 'Enter username' : 'பயனர் பெயரை உள்ளிடவும்'}
                      value={authForm.username}
                      onChange={(e) => setAuthForm({ ...authForm, username: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-[#AAA] uppercase tracking-wider ml-1">{t[lang].password}</label>
                    <input 
                      type="password" 
                      className="w-full px-5 py-3 bg-[#F9F9F9] border border-[#EEEEEE] rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all"
                      placeholder={lang === 'en' ? 'Enter password' : 'கடவுச்சொல்லை உள்ளிடவும்'}
                      value={authForm.password}
                      onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                    />
                  </div>
                </div>

                {error && <p className="text-red-500 text-xs font-medium text-center">{error}</p>}

                <button 
                  onClick={() => handleAuth(view as 'login' | 'register')}
                  className="w-full py-4 bg-rose-600 text-white rounded-xl font-bold shadow-lg shadow-rose-100 hover:bg-rose-700 transition-all"
                >
                  {view === 'login' ? t[lang].signIn : t[lang].signUp}
                </button>

                <p className="text-center text-sm text-[#888]">
                  {view === 'login' ? t[lang].dontHaveAccount : t[lang].alreadyHaveAccount}
                  <button 
                    onClick={() => setView(view === 'login' ? 'register' : 'login')}
                    className="text-rose-600 font-bold hover:underline"
                  >
                    {view === 'login' ? t[lang].signUp : t[lang].signIn}
                  </button>
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-[#E5E5E5] mt-20 py-12 px-6">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-8">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-rose-600 rounded-lg flex items-center justify-center text-white">
              <Leaf size={18} />
            </div>
            <span className="text-lg font-bold text-rose-900">DermaNature AI</span>
          </div>
          <div className="text-sm text-[#AAA]">
            © 2026 DermaNature AI. {lang === 'en' ? 'Pure Nature, Pure Skin.' : 'தூய இயற்கை, தூய சருமம்.'}
          </div>
          <div className="flex gap-6 text-sm font-medium text-[#666]">
            <button className="hover:text-rose-600">{lang === 'en' ? 'Privacy Policy' : 'தனியுரிமைக் கொள்கை'}</button>
            <button className="hover:text-rose-600">{lang === 'en' ? 'Terms of Service' : 'சேவை விதிமுறைகள்'}</button>
            <button className="hover:text-rose-600">{lang === 'en' ? 'Contact Us' : 'எங்களைத் தொடர்பு கொள்ளவும்'}</button>
          </div>
        </div>
      </footer>

      {/* Chatbot Widget */}
      <div className="fixed bottom-6 right-6 z-[100]">
        <AnimatePresence>
          {isChatOpen && (
            <motion.div
              initial={{ opacity: 0, scale: 0.8, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.8, y: 20 }}
              className="absolute bottom-0 right-0 w-[350px] sm:w-[400px] max-h-[500px] bg-white rounded-[2rem] shadow-2xl border border-[#F0F0F0] flex flex-col overflow-hidden"
            >
              {/* Chat Header */}
              <div className="p-6 bg-rose-600 text-white flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
                    <Sparkles size={20} />
                  </div>
                  <div>
                    <h4 className="font-bold">DermaBot</h4>
                    <p className="text-[10px] text-rose-100 uppercase tracking-widest font-bold">AI Skincare Guide</p>
                  </div>
                </div>
                <button onClick={() => setIsChatOpen(false)} className="p-2 hover:bg-white/10 rounded-full transition-colors">
                  <Minimize2 size={20} />
                </button>
              </div>

              {/* Chat Messages */}
              <div className="flex-1 overflow-y-auto p-6 space-y-4 min-h-[300px] scrollbar-hide">
                {chatMessages.map((msg, i) => (
                  <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[80%] p-4 rounded-2xl text-sm leading-relaxed relative group ${
                      msg.role === 'user' 
                        ? 'bg-rose-600 text-white rounded-tr-none' 
                        : 'bg-rose-50 text-rose-900 rounded-tl-none border border-rose-100'
                    }`}>
                      {msg.text}
                      {msg.role === 'model' && (
                        <button 
                          onClick={() => speak(msg.text)}
                          className="absolute -right-8 top-1/2 -translate-y-1/2 p-1 text-rose-400 hover:text-rose-600 opacity-0 group-hover:opacity-100 transition-opacity"
                          title="Read aloud"
                        >
                          <Volume2 size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {isTyping && (
                  <div className="flex justify-start">
                    <div className="bg-rose-50 p-4 rounded-2xl rounded-tl-none border border-rose-100 flex gap-1">
                      <span className="w-1.5 h-1.5 bg-rose-400 rounded-full animate-bounce" />
                      <span className="w-1.5 h-1.5 bg-rose-400 rounded-full animate-bounce [animation-delay:0.2s]" />
                      <span className="w-1.5 h-1.5 bg-rose-400 rounded-full animate-bounce [animation-delay:0.4s]" />
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Chat Input */}
              <form onSubmit={handleSendMessage} className="p-4 border-t border-[#F5F5F5] flex gap-2">
                <button 
                  type="button"
                  onClick={toggleListening}
                  className={`p-2 rounded-xl transition-all ${isListening ? 'bg-red-100 text-red-600 animate-pulse' : 'bg-rose-50 text-rose-600 hover:bg-rose-100'}`}
                  title={isListening ? "Listening..." : "Voice Input"}
                >
                  {isListening ? <MicOff size={20} /> : <Mic size={20} />}
                </button>
                <input 
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={lang === 'en' ? "Ask about skincare..." : "சரும பராமரிப்பு பற்றி கேளுங்கள்..."}
                  className="flex-1 px-4 py-2 bg-[#F9F9F9] border border-[#EEEEEE] rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                />
                <button 
                  type="submit"
                  disabled={!chatInput.trim() || isTyping}
                  className="p-2 bg-rose-600 text-white rounded-xl hover:bg-rose-700 disabled:opacity-50 transition-colors"
                >
                  <Send size={20} />
                </button>
              </form>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Floating Chat Button - Hidden when chat is open (remove on showing) */}
        {!isChatOpen && (
          <motion.button 
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.5 }}
            onClick={() => setIsChatOpen(true)}
            className="w-16 h-16 bg-rose-600 text-white rounded-full flex items-center justify-center shadow-2xl transition-all hover:scale-110 active:scale-95"
          >
            <MessageCircle size={28} />
          </motion.button>
        )}
      </div>
    </div>
  );
}
