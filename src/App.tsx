import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Search, 
  Key, 
  Briefcase, 
  GraduationCap, 
  MapPin, 
  Mail, 
  Phone, 
  CheckCircle2, 
  Building2,
  ExternalLink,
  AlertCircle,
  Loader2,
  Save,
  Unlock,
  FileSpreadsheet,
  User
} from 'lucide-react';
import { BatchProcessor } from './components/BatchProcessor';

interface ApolloPerson {
  id: string;
  name: string;
  first_name: string;
  last_name: string;
  linkedin_url: string;
  title: string;
  city: string;
  state: string;
  country: string;
  photo_url: string;
  email?: string;
  contact_emails?: any[];
  phone_numbers?: {
    raw_number?: string;
    sanitized_number?: string;
    type?: string;
  }[];
  organization?: {
    name: string;
    website_url?: string;
    logo_url?: string;
  };
  employment_history?: {
    _id: string;
    title: string;
    organization_name: string;
    start_date?: string;
    end_date?: string;
    current?: boolean;
    description?: string;
  }[];
  education?: {
    _id: string;
    degrees?: string[];
    start_date?: string;
    end_date?: string;
    organization_name: string;
  }[];
  skills?: { name: string }[] | string[];
  keywords?: string[];
  has_email?: boolean;
  has_phone?: boolean;
  has_direct_phone?: boolean;
}

export default function App() {
  const [apiKey, setApiKey] = useState('');
  const [isKeySaved, setIsKeySaved] = useState(false);
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isUnlockingEmail, setIsUnlockingEmail] = useState(false);
  const [isUnlockingPhone, setIsUnlockingPhone] = useState(false);
  const [isWaterfallEmailing, setIsWaterfallEmailing] = useState(false);
  const [isWaterfallPhoning, setIsWaterfallPhoning] = useState(false);
  const [noEmailFound, setNoEmailFound] = useState(false);
  const [noPhoneFound, setNoPhoneFound] = useState(false);
  const [activeTab, setActiveTab] = useState<'single' | 'batch'>('single');
  const [confirmUnlock, setConfirmUnlock] = useState<'email' | 'phone' | 'waterfall_email' | 'waterfall_phone' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [person, setPerson] = useState<ApolloPerson | null>(null);

  useEffect(() => {
    const savedKey = localStorage.getItem('apollo_api_key');
    if (savedKey) {
      setApiKey(savedKey);
      setIsKeySaved(true);
    }
  }, []);

  const handleSaveKey = () => {
    if (apiKey.trim()) {
      localStorage.setItem('apollo_api_key', apiKey.trim());
      setIsKeySaved(true);
    } else {
      localStorage.removeItem('apollo_api_key');
      setIsKeySaved(false);
    }
  };

  const fetchApolloData = async (revealEmail = false, revealPhone = false, runWaterfallEmail = false, runWaterfallPhone = false) => {
    // Always use our proxy to avoid CORS issues
    const response = await fetch('/api/search/person', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        api_key: apiKey,
        linkedin_url: linkedinUrl,
        reveal_personal_emails: revealEmail === true,
        reveal_phone_number: revealPhone === true,
        run_waterfall_email: runWaterfallEmail === true,
        run_waterfall_phone: runWaterfallPhone === true,
      }),
    });

    return handleApolloResponse(response);
  };

  const handleApolloResponse = async (response: Response) => {
    if (!response.ok) {
      let errorMsg = '';
      try {
        const data = await response.json();
        if (data.error) {
          errorMsg = typeof data.error === 'string' ? data.error : JSON.stringify(data.error);
        } else if (data.message) {
          errorMsg = typeof data.message === 'string' ? data.message : JSON.stringify(data.message);
        } else if (data.errors) {
          errorMsg = JSON.stringify(data.errors);
        }
      } catch (e) {}

      switch (response.status) {
        case 401:
          throw new Error('API密钥无效或未授权 (401)。请检查您填写的 Apollo API Key 是否正确。');
        case 402:
          throw new Error('额度不足 (402)。您的 Apollo 账户可能没有足够的额度来解锁此信息。');
        case 403:
          throw new Error(`权限被拒绝 (403)。${errorMsg ? `Apollo 提示: ${errorMsg}` : '您的 API Key 可能没有权限执行此操作，或者额度已耗尽。'}`);
        case 404:
          throw new Error('未找到该 LinkedIn 对应的用户信息 (404)。Apollo 数据库中可能没有此人的数据。');
        case 422:
          throw new Error(`请求参数无效 (422)。${errorMsg ? `Apollo 提示: ${errorMsg}` : '请确保输入的 LinkedIn 链接格式正确。'}`);
        case 429:
          throw new Error('请求过于频繁，已达到 API 速率限制 (429)。请稍后再试或升级您的 Apollo 套餐。');
        case 500:
          throw new Error('Apollo 服务器内部错误 (500)。请稍后再试。');
        default:
          throw new Error(`请求失败 (${response.status})。${errorMsg ? `详细信息: ${errorMsg}` : '请检查网络或 API Key 设置。'}`);
      }
    }

    return response.json();
  };

  // Reset flags when searching a new person
  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey) {
      setError('请先输入并保存您的 Apollo API Key。');
      return;
    }
    if (!linkedinUrl) {
      setError('请输入 LinkedIn 个人主页链接。');
      return;
    }

    setIsLoading(true);
    setError(null);
    setPerson(null);
    setNoEmailFound(false);
    setNoPhoneFound(false);

    try {
      // Explicitly pass false to ensure we don't consume credits on initial search
      const data = await fetchApolloData(false, false);
      if (data.person) {
        setPerson(data.person);
      } else {
        setError('未找到该 LinkedIn 对应的用户信息。Apollo 数据库中可能没有此人的数据。');
      }
    } catch (err: any) {
      if (err.name === 'TypeError' && err.message === 'Failed to fetch') {
        setError('网络请求失败 (Failed to fetch)。如果您在本地运行，请确保使用 `npm run dev` 启动项目，并关闭广告拦截插件。详情请查看 README.md。');
      } else {
        setError(err.message || '发生未知错误，请重试。');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleUnlock = async (type: 'email' | 'phone' | 'waterfall_email' | 'waterfall_phone') => {
    if (!apiKey || !linkedinUrl || !person) return;

    setConfirmUnlock(null);
    if (type === 'email') setIsUnlockingEmail(true);
    if (type === 'phone') setIsUnlockingPhone(true);
    if (type === 'waterfall_email') setIsWaterfallEmailing(true);
    if (type === 'waterfall_phone') setIsWaterfallPhoning(true);
    setError(null);

    try {
      const isEmail = type === 'email';
      const isPhone = type === 'phone';
      const isWaterfallEmail = type === 'waterfall_email';
      const isWaterfallPhone = type === 'waterfall_phone';

      // For revealing, we must use the proxy
      const data = await fetchApolloData(isEmail, isPhone, isWaterfallEmail, isWaterfallPhone);
      
      if (data.person) {
        setPerson(prev => prev ? { ...prev, ...data.person } : data.person);
      }

      const checkHasEmail = (p: any) => (p?.email && !p.email.includes('*')) || (p?.contact_emails && p.contact_emails.some((e: any) => e.email && !e.email.includes('*')));
      const checkHasPhone = (p: any) => (p?.phone_numbers && p.phone_numbers.length > 0) || (p?.mobile_phone && !p.mobile_phone.includes('*')) || (p?.direct_phone && !p.direct_phone.includes('*'));

      const gotEmailSync = checkHasEmail(data.person);
      const gotPhoneSync = checkHasPhone(data.person);

      const requestedEmail = isEmail || isWaterfallEmail;
      const requestedPhone = isPhone || isWaterfallPhone;

      const needsEmailPolling = isWaterfallEmail && !gotEmailSync;
      const needsPhonePolling = isWaterfallPhone && !gotPhoneSync;

      if (!needsEmailPolling && !needsPhonePolling) {
        if (requestedEmail) {
          if (!gotEmailSync) setNoEmailFound(true);
          setIsUnlockingEmail(false);
          setIsWaterfallEmailing(false);
        }
        if (requestedPhone) {
          if (!gotPhoneSync) setNoPhoneFound(true);
          setIsUnlockingPhone(false);
          setIsWaterfallPhoning(false);
        }
        return;
      }

      // For waterfall requests that didn't return synchronously, poll the webhook result
      let attempts = 0;
      const maxAttempts = 120; // 10 minutes (every 5 seconds)
      
      const pollInterval = setInterval(async () => {
          attempts++;
          try {
            const res = await fetch(`/api/search/webhook-result/${person.id}`);
            const result = await res.json();
            
            if (result.status === 'success') {
              clearInterval(pollInterval);
              setPerson(prev => prev ? { ...prev, ...result.data } : result.data);
              
              if (isPhone || isWaterfallPhone) {
                const hasPhone = result.data.phone_numbers && result.data.phone_numbers.length > 0;
                if (!hasPhone) setNoPhoneFound(true);
                setIsUnlockingPhone(false);
                setIsWaterfallPhoning(false);
              }
              if (isWaterfallEmail) {
                const hasEmail = (result.data.email && !result.data.email.includes('*')) || 
                                 (result.data.contact_emails && result.data.contact_emails.some((e: any) => e.email && !e.email.includes('*'))) ||
                                 (result.data.emails && result.data.emails.length > 0);
                if (!hasEmail) setNoEmailFound(true);
                setIsWaterfallEmailing(false);
              }
            } else if (attempts >= maxAttempts) {
              clearInterval(pollInterval);
              setError('获取信息超时 (等待了10分钟)。如果您在本地运行，请确保已配置 ngrok 并在 .env 中设置了 APP_URL，然后重启服务。Apollo 的 Webhook 有时需要几分钟才能返回。');
              if (isPhone) setIsUnlockingPhone(false);
              if (isWaterfallPhone) setIsWaterfallPhoning(false);
              if (isWaterfallEmail) setIsWaterfallEmailing(false);
            }
          } catch (e) {
            console.error('Polling error', e);
          }
        }, 5000);
        
        return;
    } catch (err: any) {
      setError(err.message || `操作失败，请重试。`);
      if (type === 'email') setIsUnlockingEmail(false);
      if (type === 'phone') setIsUnlockingPhone(false);
      if (type === 'waterfall_email') setIsWaterfallEmailing(false);
      if (type === 'waterfall_phone') setIsWaterfallPhoning(false);
    }
  };

  const validContactEmail = person?.contact_emails?.find(e => e.email && !e.email.includes('*'))?.email;
  const isEmailUnlocked = (person?.email && !person.email.includes('*')) || !!validContactEmail;
  const displayEmail = isEmailUnlocked ? (person?.email && !person.email.includes('*') ? person.email : validContactEmail) : null;

  // Helper to get unlocked phone
  const getUnlockedPhone = (p: any) => {
    if (!p) return null;
    if (p.mobile_phone && !p.mobile_phone.includes('*')) return p.mobile_phone;
    if (p.direct_phone && !p.direct_phone.includes('*')) return p.direct_phone;
    if (p.phone_numbers && Array.isArray(p.phone_numbers)) {
      for (const phone of p.phone_numbers) {
        if (phone.sanitized_number && !phone.sanitized_number.includes('*')) return phone.sanitized_number;
        if (phone.raw_number && !phone.raw_number.includes('*')) return phone.raw_number;
      }
    }
    return null;
  };

  const hasAnyPhoneIndicator = person ? (
    person.has_phone || 
    person.has_direct_phone || 
    person.mobile_phone || 
    person.direct_phone || 
    (person.phone_numbers && person.phone_numbers.length > 0)
  ) : false;

  const displayPhone = getUnlockedPhone(person);
  const isPhoneUnlocked = !!displayPhone;

  const formatDate = (dateString?: string) => {
    if (!dateString) return '';
    try {
      const date = new Date(dateString);
      if (isNaN(date.getTime())) return dateString;
      return date.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long' });
    } catch {
      return dateString;
    }
  };

  return (
    <div className="min-h-screen bg-emerald-50/30 font-sans text-slate-800 selection:bg-emerald-200">
      {/* Header */}
      <header className="bg-white border-b border-emerald-100 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-emerald-500 p-2 rounded-xl">
              <Briefcase className="w-5 h-5 text-white" />
            </div>
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">AnyJob Apollo</h1>
          </div>
          
          {/* API Key Input */}
          <div className="flex items-center gap-2">
            <div className="relative group">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Key className="h-4 w-4 text-slate-400 group-focus-within:text-emerald-500 transition-colors" />
              </div>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setIsKeySaved(false);
                }}
                placeholder="Apollo API Key"
                className="block w-48 sm:w-64 pl-10 pr-3 py-2 border border-slate-200 rounded-lg leading-5 bg-slate-50 placeholder-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 sm:text-sm transition-all"
              />
            </div>
            <button
              onClick={handleSaveKey}
              className={`p-2 rounded-lg border transition-all flex items-center gap-2 ${
                isKeySaved 
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-600' 
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
              title={isKeySaved ? "已保存" : "保存 Key"}
            >
              {isKeySaved ? <CheckCircle2 className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              <span className="sr-only sm:not-sr-only sm:text-sm font-medium">
                {isKeySaved ? '已保存' : '保存'}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {/* Tabs */}
        <div className="flex justify-center mb-8">
          <div className="bg-slate-100 p-1 rounded-xl inline-flex shadow-sm">
            <button
              onClick={() => setActiveTab('single')}
              className={`flex items-center gap-2 px-6 py-2.5 rounded-lg text-sm font-medium transition-all ${
                activeTab === 'single' 
                  ? 'bg-white text-emerald-700 shadow-sm' 
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
              }`}
            >
              <User className="w-4 h-4" />
              单人查询
            </button>
            <button
              onClick={() => setActiveTab('batch')}
              className={`flex items-center gap-2 px-6 py-2.5 rounded-lg text-sm font-medium transition-all ${
                activeTab === 'batch' 
                  ? 'bg-white text-indigo-700 shadow-sm' 
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4" />
              批量查询
            </button>
          </div>
        </div>

        {activeTab === 'single' ? (
          <>
            {/* Search Section */}
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-white rounded-2xl shadow-sm border border-emerald-100 p-6 mb-8"
            >
          <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-grow">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                <Search className="h-5 w-5 text-slate-400" />
              </div>
              <input
                type="url"
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
                placeholder="输入 LinkedIn 个人主页链接 (例如: https://www.linkedin.com/in/johndoe)"
                className="block w-full pl-11 pr-4 py-3 border border-slate-200 rounded-xl leading-5 bg-slate-50 placeholder-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all text-base"
                required
              />
            </div>
            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex items-center justify-center px-6 py-3 border border-transparent text-base font-medium rounded-xl text-white bg-emerald-600 hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-emerald-500 disabled:opacity-70 disabled:cursor-not-allowed transition-all shadow-sm whitespace-nowrap"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                  获取中...
                </>
              ) : (
                '获取简历信息'
              )}
            </button>
          </form>

          <AnimatePresence>
            {error && (
              <motion.div 
                initial={{ opacity: 0, height: 0, marginTop: 0 }}
                animate={{ opacity: 1, height: 'auto', marginTop: 16 }}
                exit={{ opacity: 0, height: 0, marginTop: 0 }}
                className="bg-red-50 border border-red-100 rounded-xl p-4 flex items-start gap-3 overflow-hidden"
              >
                <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
                <p className="text-sm text-red-700">{error}</p>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        {/* Results Section */}
        <AnimatePresence mode="wait">
          {person && (
            <motion.div
              key="resume"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="bg-white rounded-2xl shadow-sm border border-emerald-100 overflow-hidden"
            >
              {/* Profile Header */}
              <div className="bg-emerald-900 px-6 py-8 sm:p-10 text-white relative overflow-hidden">
                <div className="absolute top-0 right-0 -mt-16 -mr-16 w-64 h-64 bg-emerald-800 rounded-full opacity-50 blur-3xl"></div>
                <div className="absolute bottom-0 left-0 -mb-16 -ml-16 w-48 h-48 bg-emerald-700 rounded-full opacity-50 blur-3xl"></div>
                
                <div className="relative z-10 flex flex-col sm:flex-row gap-6 items-start sm:items-center">
                  {person.photo_url ? (
                    <img 
                      src={person.photo_url} 
                      alt={person.name} 
                      className="w-24 h-24 sm:w-32 sm:h-32 rounded-2xl object-cover border-4 border-white/20 shadow-xl bg-emerald-800"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-24 h-24 sm:w-32 sm:h-32 rounded-2xl bg-emerald-800 border-4 border-white/20 shadow-xl flex items-center justify-center text-4xl font-bold text-emerald-200">
                      {person.first_name?.[0]}{person.last_name?.[0]}
                    </div>
                  )}
                  
                  <div className="flex-grow">
                    <h2 className="text-3xl sm:text-4xl font-bold tracking-tight mb-2">
                      {person.name || [person.first_name, person.last_name].filter(Boolean).join(' ') || '未知姓名'}
                    </h2>
                    <p className="text-emerald-100 text-lg sm:text-xl font-medium mb-4">
                      {person.title} {person.organization?.name && `at ${person.organization.name}`}
                    </p>
                    
                    <div className="flex flex-wrap gap-4 text-sm text-emerald-200/80">
                      {(person.city || person.state || person.country) && (
                        <div className="flex items-center gap-1.5">
                          <MapPin className="w-4 h-4" />
                          <span>{[person.city, person.state, person.country].filter(Boolean).join(', ')}</span>
                        </div>
                      )}
                      {person.linkedin_url && (
                        <a 
                          href={person.linkedin_url} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="flex items-center gap-1.5 hover:text-white transition-colors"
                        >
                          <ExternalLink className="w-4 h-4" />
                          <span>LinkedIn 主页</span>
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Contact Info Status & Unlock Buttons */}
              <div className="bg-emerald-50/50 border-b border-emerald-100 px-6 py-4 flex flex-col sm:flex-row flex-wrap gap-6">
                
                {/* Email Section */}
                <div className="flex items-center gap-3">
                  <div className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium border ${isEmailUnlocked ? 'bg-emerald-100 border-emerald-200 text-emerald-800' : noEmailFound ? 'bg-red-50 border-red-200 text-red-600' : 'bg-slate-100 border-slate-200 text-slate-500'}`}>
                    <Mail className="w-4 h-4" />
                    {isEmailUnlocked ? (
                      <span className="font-bold">{displayEmail}</span>
                    ) : noEmailFound ? (
                      <span>未找到邮箱</span>
                    ) : (
                      <span>{person.has_email ? '邮箱未解锁' : '未找到邮箱信息'}</span>
                    )}
                    {isEmailUnlocked && <CheckCircle2 className="w-4 h-4 ml-1 text-emerald-600" />}
                  </div>
                  
                  {!isEmailUnlocked && (
                    <div className="flex gap-2">
                      {person.has_email && !noEmailFound && (
                        <button
                          onClick={() => setConfirmUnlock('email')}
                          disabled={isUnlockingEmail || isWaterfallEmailing}
                          className="text-sm px-4 py-2 bg-emerald-600 text-white rounded-full font-medium hover:bg-emerald-700 transition-colors disabled:opacity-70 flex items-center gap-2 shadow-sm"
                        >
                          {isUnlockingEmail ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unlock className="w-4 h-4" />}
                          解锁邮箱
                        </button>
                      )}
                      <button
                        onClick={() => setConfirmUnlock('waterfall_email')}
                        disabled={isUnlockingEmail || isWaterfallEmailing}
                        className="text-sm px-4 py-2 bg-indigo-600 text-white rounded-full font-medium hover:bg-indigo-700 transition-colors disabled:opacity-70 flex items-center gap-2 shadow-sm"
                        title="使用 Waterfall 深度搜索第三方数据源，可能消耗更多额度"
                      >
                        {isWaterfallEmailing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                        深度获取邮箱
                      </button>
                    </div>
                  )}
                </div>

                {/* Phone Section */}
                <div className="flex items-center gap-3">
                  <div className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium border ${isPhoneUnlocked ? 'bg-emerald-100 border-emerald-200 text-emerald-800' : noPhoneFound ? 'bg-red-50 border-red-200 text-red-600' : 'bg-slate-100 border-slate-200 text-slate-500'}`}>
                    <Phone className="w-4 h-4" />
                    {isPhoneUnlocked ? (
                      <span className="font-bold">{displayPhone}</span>
                    ) : noPhoneFound ? (
                      <span>未找到电话</span>
                    ) : (
                      <span>{hasAnyPhoneIndicator ? '电话未解锁' : '未找到电话信息'}</span>
                    )}
                    {isPhoneUnlocked && <CheckCircle2 className="w-4 h-4 ml-1 text-emerald-600" />}
                  </div>

                  {!isPhoneUnlocked && (
                    <div className="flex gap-2">
                      {hasAnyPhoneIndicator && !noPhoneFound && (
                        <button
                          onClick={() => setConfirmUnlock('phone')}
                          disabled={isUnlockingPhone || isWaterfallPhoning}
                          className="text-sm px-4 py-2 bg-emerald-600 text-white rounded-full font-medium hover:bg-emerald-700 transition-colors disabled:opacity-70 flex items-center gap-2 shadow-sm"
                        >
                          {isUnlockingPhone ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unlock className="w-4 h-4" />}
                          解锁电话
                        </button>
                      )}
                      <button
                        onClick={() => setConfirmUnlock('waterfall_phone')}
                        disabled={isUnlockingPhone || isWaterfallPhoning}
                        className="text-sm px-4 py-2 bg-indigo-600 text-white rounded-full font-medium hover:bg-indigo-700 transition-colors disabled:opacity-70 flex items-center gap-2 shadow-sm"
                        title="使用 Waterfall 深度搜索第三方数据源，可能消耗更多额度"
                      >
                        {isWaterfallPhoning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                        深度获取电话
                      </button>
                    </div>
                  )}
                </div>

              </div>

              <div className="p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-3 gap-10">
                {/* Main Content (Experience & Education) */}
                <div className="lg:col-span-2 space-y-10">
                  
                  {/* Experience */}
                  {person.employment_history && person.employment_history.length > 0 && (
                    <section>
                      <div className="flex items-center gap-3 mb-6">
                        <div className="bg-emerald-100 p-2 rounded-lg text-emerald-600">
                          <Briefcase className="w-5 h-5" />
                        </div>
                        <h3 className="text-xl font-bold text-slate-900">工作经历</h3>
                      </div>
                      
                      <div className="space-y-6 relative before:absolute before:inset-0 before:ml-5 before:-translate-x-px before:h-full before:w-0.5 before:bg-gradient-to-b before:from-transparent before:via-emerald-200 before:to-transparent">
                        {person.employment_history.map((job, index) => (
                          <div key={job._id || index} className="relative flex items-start gap-6">
                            <div className="flex items-center justify-center w-10 h-10 rounded-full border-4 border-white bg-emerald-100 text-emerald-600 shadow shrink-0 z-10">
                              <Building2 className="w-4 h-4" />
                            </div>
                            <div className="flex-1 p-5 rounded-2xl bg-white border border-slate-100 shadow-sm hover:shadow-md transition-shadow">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-1 gap-2">
                                <h4 className="font-bold text-slate-900 text-lg">{job.title}</h4>
                                <span className="text-xs font-medium text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full whitespace-nowrap w-fit">
                                  {formatDate(job.start_date)} - {job.current ? '至今' : formatDate(job.end_date)}
                                </span>
                              </div>
                              <p className="text-slate-600 font-medium mb-3">{job.organization_name}</p>
                              {job.description && (
                                <p className="text-slate-500 text-sm leading-relaxed line-clamp-3 hover:line-clamp-none transition-all">
                                  {job.description}
                                </p>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Education */}
                  {person.education && person.education.length > 0 && (
                    <section>
                      <div className="flex items-center gap-3 mb-6">
                        <div className="bg-emerald-100 p-2 rounded-lg text-emerald-600">
                          <GraduationCap className="w-5 h-5" />
                        </div>
                        <h3 className="text-xl font-bold text-slate-900">教育背景</h3>
                      </div>
                      
                      <div className="grid gap-4">
                        {person.education.map((edu, index) => (
                          <div key={edu._id || index} className="p-5 rounded-2xl bg-slate-50 border border-slate-100 flex flex-col sm:flex-row justify-between gap-4">
                            <div>
                              <h4 className="font-bold text-slate-900 text-lg mb-1">{edu.organization_name}</h4>
                              {edu.degrees && edu.degrees.length > 0 && (
                                <p className="text-slate-600 font-medium">{edu.degrees.join(', ')}</p>
                              )}
                            </div>
                            {(edu.start_date || edu.end_date) && (
                              <div className="text-sm font-medium text-slate-500 shrink-0">
                                {formatDate(edu.start_date)} {edu.end_date ? `- ${formatDate(edu.end_date)}` : ''}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>

                {/* Sidebar (Skills & Keywords) */}
                <div className="space-y-8">
                  {person.skills && person.skills.length > 0 && (
                    <section>
                      <h3 className="text-lg font-bold text-slate-900 mb-4 pb-2 border-b border-slate-100">技能</h3>
                      <div className="flex flex-wrap gap-2">
                        {person.skills.map((skill, index) => {
                          const skillName = typeof skill === 'string' ? skill : skill.name;
                          return (
                            <span key={index} className="px-3 py-1.5 bg-slate-100 text-slate-700 rounded-lg text-sm font-medium hover:bg-emerald-50 hover:text-emerald-700 transition-colors cursor-default">
                              {skillName}
                            </span>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {person.keywords && person.keywords.length > 0 && (
                    <section>
                      <h3 className="text-lg font-bold text-slate-900 mb-4 pb-2 border-b border-slate-100">关键词</h3>
                      <div className="flex flex-wrap gap-2">
                        {person.keywords.map((keyword, index) => (
                          <span key={index} className="px-3 py-1 text-xs font-medium border border-slate-200 text-slate-500 rounded-full">
                            {keyword}
                          </span>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
          </>
        ) : (
          <BatchProcessor apiKey={apiKey} />
        )}
      </main>

      {/* Confirmation Modal */}
      <AnimatePresence>
        {confirmUnlock && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden"
            >
              <div className="p-6">
                <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mb-4">
                  <AlertCircle className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-bold text-slate-900 mb-2">
                  确认{confirmUnlock.includes('waterfall') ? '深度获取' : '解锁'}
                  {confirmUnlock.includes('email') ? '邮箱' : '电话'}？
                </h3>
                <p className="text-slate-600 mb-6">
                  此操作将调用 Apollo API 并<strong className="text-slate-900">消耗您的账户额度</strong> (Credits)。
                  {confirmUnlock.includes('waterfall') && <span className="block mt-2 text-amber-600">注意：Waterfall 深度搜索可能会消耗更多的额度。</span>}
                  您确定要继续吗？
                </p>
                <div className="flex gap-3 justify-end">
                  <button
                    onClick={() => setConfirmUnlock(null)}
                    className="px-4 py-2 rounded-xl font-medium text-slate-600 hover:bg-slate-100 transition-colors"
                  >
                    取消
                  </button>
                  <button
                    onClick={() => handleUnlock(confirmUnlock)}
                    className={`px-4 py-2 rounded-xl font-medium text-white transition-colors shadow-sm ${confirmUnlock.includes('waterfall') ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}
                  >
                    确认{confirmUnlock.includes('waterfall') ? '获取' : '解锁'}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
