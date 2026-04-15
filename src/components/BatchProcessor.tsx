import React, { useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import { Upload, Play, Download, CheckCircle2, XCircle, Loader2, AlertCircle, FileSpreadsheet, Mail, Phone, Building2, Briefcase, ExternalLink, User } from 'lucide-react';

interface BatchProcessorProps {
  apiKey: string;
}

interface CandidateRow {
  originalData: any;
  linkedinUrl: string;
  status: 'pending' | 'processing' | 'success' | 'error';
  result?: any;
  error?: string;
}

export function BatchProcessor({ apiKey }: BatchProcessorProps) {
  const [candidates, setCandidates] = useState<CandidateRow[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [revealEmail, setRevealEmail] = useState(false);
  const [revealPhone, setRevealPhone] = useState(false);
  const [runWaterfallEmail, setRunWaterfallEmail] = useState(false);
  const [runWaterfallPhone, setRunWaterfallPhone] = useState(false);
  const [unlockingStatus, setUnlockingStatus] = useState<Record<number, { email?: boolean, phone?: boolean, waterfall_email?: boolean, waterfall_phone?: boolean }>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSingleUnlock = async (index: number, type: 'email' | 'phone' | 'waterfall_email' | 'waterfall_phone') => {
    if (!apiKey) {
      alert('请先在上方输入 Apollo API Key');
      return;
    }

    const candidate = candidates[index];
    if (!candidate || !candidate.linkedinUrl) return;

    setUnlockingStatus(prev => ({
      ...prev,
      [index]: { ...prev[index], [type]: true }
    }));

    try {
      const isEmail = type === 'email';
      const isPhone = type === 'phone';
      const isWaterfallEmail = type === 'waterfall_email';
      const isWaterfallPhone = type === 'waterfall_phone';

      const response = await fetch('/api/search/person', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          api_key: apiKey,
          linkedin_url: candidate.linkedinUrl,
          reveal_personal_emails: isEmail || isWaterfallEmail,
          reveal_phone_number: isPhone || isWaterfallPhone,
          run_waterfall_email: isWaterfallEmail,
          run_waterfall_phone: isWaterfallPhone,
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      let enrichedData = data.person;

      const checkHasPhone = (p: any) => (p?.phone_numbers && p.phone_numbers.length > 0) || (p?.mobile_phone && !p.mobile_phone.includes('*')) || (p?.direct_phone && !p.direct_phone.includes('*'));
      const checkHasEmail = (p: any) => (p?.email && !p.email.includes('*')) || (p?.contact_emails && p.contact_emails.some((e: any) => e.email && !e.email.includes('*')));

      const needsPhonePolling = isWaterfallPhone && !checkHasPhone(data.person);
      const needsEmailPolling = isWaterfallEmail && !checkHasEmail(data.person);

      if ((needsPhonePolling || needsEmailPolling) && data.person?.id) {
        let attempts = 0;
        while (attempts < 12) {
          await new Promise(resolve => setTimeout(resolve, 5000));
          const res = await fetch(`/api/search/webhook-result/${data.person.id}`);
          const result = await res.json();
          if (result.status === 'success') {
            enrichedData = { ...enrichedData, ...result.data };
            break;
          }
          attempts++;
        }
      }

      const updatedCandidates = [...candidates];
      updatedCandidates[index].result = { ...updatedCandidates[index].result, ...enrichedData };
      setCandidates(updatedCandidates);

    } catch (error: any) {
      alert(`解锁失败: ${error.message}`);
    } finally {
      setUnlockingStatus(prev => ({
        ...prev,
        [index]: { ...prev[index], [type]: false }
      }));
    }
  };

  const cleanLinkedInUrl = (url: string) => {
    if (!url || typeof url !== 'string') return '';
    const match = url.match(/(https?:\/\/(www\.)?linkedin\.com\/in\/[^/?#]+)/i);
    return match ? match[1] : '';
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const buffer = evt.target?.result as ArrayBuffer;
        let wb;

        // Check if it's a CSV file
        if (file.name.toLowerCase().endsWith('.csv')) {
          // Try UTF-8 first
          let isUtf8 = true;
          try {
            new TextDecoder('utf-8', { fatal: true }).decode(buffer);
          } catch (e) {
            isUtf8 = false;
          }
          
          // If not UTF-8, assume GBK (common for Chinese Excel CSVs)
          const decoder = new TextDecoder(isUtf8 ? 'utf-8' : 'gbk');
          const csvText = decoder.decode(buffer);
          wb = XLSX.read(csvText, { type: 'string' });
        } else {
          // For .xlsx and .xls files
          const data = new Uint8Array(buffer);
          wb = XLSX.read(data, { type: 'array' });
        }

        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const rows = XLSX.utils.sheet_to_json(ws);

        const parsedCandidates: CandidateRow[] = [];

        rows.forEach((row: any) => {
          // Find the column that contains a LinkedIn URL
          let foundUrl = '';
          for (const key in row) {
            const val = String(row[key]);
            if (val.includes('linkedin.com/in/')) {
              foundUrl = cleanLinkedInUrl(val);
              break;
            }
          }

          if (foundUrl) {
            parsedCandidates.push({
              originalData: row,
              linkedinUrl: foundUrl,
              status: 'pending'
            });
          }
        });

        setCandidates(parsedCandidates);
        setProgress(0);
      } catch (error) {
        console.error('Error parsing file:', error);
        alert('解析文件失败，请确保上传的是有效的 Excel 或 CSV 文件。');
      }
    };
    reader.readAsArrayBuffer(file);
    
    // Reset input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const processBatch = async () => {
    if (!apiKey) {
      alert('请先在上方输入 Apollo API Key');
      return;
    }

    setIsProcessing(true);
    setProgress(0);

    const updatedCandidates = [...candidates];

    for (let i = 0; i < updatedCandidates.length; i++) {
      if (updatedCandidates[i].status === 'success') continue; // Skip already successful

      updatedCandidates[i].status = 'processing';
      setCandidates([...updatedCandidates]);

      try {
        const response = await fetch('/api/search/person', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            api_key: apiKey,
            linkedin_url: updatedCandidates[i].linkedinUrl,
            reveal_personal_emails: revealEmail,
            reveal_phone_number: revealPhone,
            run_waterfall_email: runWaterfallEmail,
            run_waterfall_phone: runWaterfallPhone,
          }),
        });

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await response.json();
        
        const checkHasPhone = (p: any) => (p?.phone_numbers && p.phone_numbers.length > 0) || (p?.mobile_phone && !p.mobile_phone.includes('*')) || (p?.direct_phone && !p.direct_phone.includes('*'));
        const checkHasEmail = (p: any) => (p?.email && !p.email.includes('*')) || (p?.contact_emails && p.contact_emails.some((e: any) => e.email && !e.email.includes('*'))) || (p?.emails && p.emails.length > 0);

        const needsPhonePolling = runWaterfallPhone && !checkHasPhone(data.person);
        const needsEmailPolling = runWaterfallEmail && !checkHasEmail(data.person);

        if ((needsPhonePolling || needsEmailPolling) && data.person?.id) {
           // If we didn't get the data synchronously, poll the webhook result
           let attempts = 0;
           let enrichedData = data.person;
           while (attempts < 120) { // Poll for up to 10 minutes (120 * 5s)
             await new Promise(resolve => setTimeout(resolve, 5000));
             const res = await fetch(`/api/search/webhook-result/${data.person.id}`);
             const result = await res.json();
             if (result.status === 'success') {
               enrichedData = { ...enrichedData, ...result.data };
               break;
             }
             attempts++;
           }
           updatedCandidates[i].result = enrichedData;
        } else {
           updatedCandidates[i].result = data.person;
        }
        
        updatedCandidates[i].status = 'success';
      } catch (error: any) {
        updatedCandidates[i].status = 'error';
        updatedCandidates[i].error = error.message;
      }

      setCandidates([...updatedCandidates]);
      setProgress(Math.round(((i + 1) / updatedCandidates.length) * 100));
      
      // Add a small delay between requests to avoid rate limits
      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    setIsProcessing(false);
  };

  const downloadResults = () => {
    const exportData = candidates.map(c => {
      const person = c.result || {};
      
      // Extract email
      const validContactEmail = person.contact_emails?.find((e: any) => e.email && !e.email.includes('*'))?.email;
      const email = (person.email && !person.email.includes('*')) ? person.email : validContactEmail || '';

      // Extract phone
      let phone = '';
      if (person.mobile_phone && !person.mobile_phone.includes('*')) phone = person.mobile_phone;
      else if (person.direct_phone && !person.direct_phone.includes('*')) phone = person.direct_phone;
      else {
        const phoneObj = person.phone_numbers?.find((p: any) => 
          (p.sanitized_number && !p.sanitized_number.includes('*')) || 
          (p.raw_number && !p.raw_number.includes('*'))
        );
        if (phoneObj) {
          phone = (phoneObj.sanitized_number && !phoneObj.sanitized_number.includes('*')) ? phoneObj.sanitized_number : phoneObj.raw_number;
        }
      }

      return {
        ...c.originalData,
        'Cleaned LinkedIn': c.linkedinUrl,
        'Apollo Name': person.name || '',
        'Apollo Title': person.title || '',
        'Apollo Company': person.organization?.name || '',
        'Apollo Email': email,
        'Apollo Phone': phone,
        'Status': c.status === 'success' ? '成功' : c.status === 'error' ? '失败' : '未处理',
        'Error': c.error || ''
      };
    });

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Results");
    XLSX.writeFile(wb, "apollo_batch_results.xlsx");
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden mt-8">
      <div className="p-6 border-b border-slate-100 bg-slate-50/50">
        <div className="flex items-center gap-3 mb-2">
          <div className="bg-indigo-100 p-2 rounded-lg text-indigo-600">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <h2 className="text-xl font-bold text-slate-800">批量查询 (Excel/CSV)</h2>
        </div>
        <p className="text-slate-500 text-sm ml-12">
          上传包含 LinkedIn 链接的表格文件，系统会自动提取链接并批量查询候选人信息。
        </p>
      </div>

      <div className="p-6 space-y-6">
        {/* Controls */}
        <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between bg-slate-50 p-4 rounded-xl border border-slate-100">
          <div className="flex items-center gap-4">
            <input
              type="file"
              accept=".xlsx, .xls, .csv"
              className="hidden"
              ref={fileInputRef}
              onChange={handleFileUpload}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isProcessing}
              className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50 font-medium text-sm shadow-sm"
            >
              <Upload className="w-4 h-4" />
              上传文件
            </button>
            <span className="text-sm text-slate-500">
              {candidates.length > 0 ? `已识别 ${candidates.length} 个候选人` : '支持 .xlsx, .csv 格式'}
            </span>
          </div>

          {candidates.length > 0 && (
            <div className="flex items-center gap-4 flex-wrap justify-end">
              <div className="flex items-center gap-4 text-sm flex-wrap">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input 
                    type="checkbox" 
                    checked={revealEmail} 
                    onChange={e => setRevealEmail(e.target.checked)}
                    disabled={isProcessing}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-slate-700">解锁邮箱</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input 
                    type="checkbox" 
                    checked={revealPhone} 
                    onChange={e => setRevealPhone(e.target.checked)}
                    disabled={isProcessing}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-slate-700">解锁电话</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer" title="使用 Waterfall 深度搜索第三方数据源，可能消耗更多额度">
                  <input 
                    type="checkbox" 
                    checked={runWaterfallEmail} 
                    onChange={e => setRunWaterfallEmail(e.target.checked)}
                    disabled={isProcessing}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-slate-700">深度邮箱(Waterfall)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer" title="使用 Waterfall 深度搜索第三方数据源，可能消耗更多额度">
                  <input 
                    type="checkbox" 
                    checked={runWaterfallPhone} 
                    onChange={e => setRunWaterfallPhone(e.target.checked)}
                    disabled={isProcessing}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-slate-700">深度电话(Waterfall)</span>
                </label>
              </div>
              
              <button
                onClick={processBatch}
                disabled={isProcessing || !apiKey}
                className="flex items-center gap-2 px-5 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50 font-medium text-sm shadow-sm"
              >
                {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                {isProcessing ? '处理中...' : '开始批量查询'}
              </button>
              
              <button
                onClick={downloadResults}
                disabled={isProcessing || candidates.every(c => c.status === 'pending')}
                className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors disabled:opacity-50 font-medium text-sm shadow-sm"
              >
                <Download className="w-4 h-4" />
                导出结果
              </button>
            </div>
          )}
        </div>

        {/* Progress Bar */}
        {isProcessing && (
          <div className="space-y-2">
            <div className="flex justify-between text-sm font-medium text-slate-600">
              <span>处理进度</span>
              <span>{progress}%</span>
            </div>
            <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
              <div 
                className="bg-indigo-600 h-2.5 rounded-full transition-all duration-300 ease-out" 
                style={{ width: `${progress}%` }}
              ></div>
            </div>
          </div>
        )}

        {/* Cards Grid */}
        {candidates.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {candidates.map((candidate, index) => {
              const person = candidate.result || {};
              
              // Helper to get email status
              const getEmailInfo = () => {
                if (!person || Object.keys(person).length === 0) return { text: '等待查询...', color: 'text-slate-400', isUnlocked: false, hasRecord: false };
                
                const validContactEmail = person.contact_emails?.find((e: any) => e.email && !e.email.includes('*'))?.email;
                const unlockedEmail = (person.email && !person.email.includes('*')) ? person.email : validContactEmail;
                
                if (unlockedEmail) return { text: unlockedEmail, color: 'text-emerald-600 font-bold', isUnlocked: true, hasRecord: true };
                
                const hasMaskedEmail = (person.email && person.email.includes('*')) || 
                                       (person.contact_emails && person.contact_emails.length > 0);
                
                if (hasMaskedEmail || person.has_email) {
                  if (revealEmail || runWaterfallEmail) return { text: '有记录，但本次未成功解锁', color: 'text-amber-600', isUnlocked: false, hasRecord: true };
                  return { text: '有记录 (未勾选解锁)', color: 'text-slate-500', isUnlocked: false, hasRecord: true };
                }
                return { text: '数据库中无邮箱', color: 'text-red-500', isUnlocked: false, hasRecord: false };
              };

              // Helper to get phone status
              const getPhoneInfo = () => {
                if (!person || Object.keys(person).length === 0) return { text: '等待查询...', color: 'text-slate-400', isUnlocked: false, hasRecord: false };
                
                let unlockedPhone = null;
                if (person.mobile_phone && !person.mobile_phone.includes('*')) unlockedPhone = person.mobile_phone;
                else if (person.direct_phone && !person.direct_phone.includes('*')) unlockedPhone = person.direct_phone;
                else {
                  const phoneObj = person.phone_numbers?.find((p: any) => 
                    (p.sanitized_number && !p.sanitized_number.includes('*')) || 
                    (p.raw_number && !p.raw_number.includes('*'))
                  );
                  if (phoneObj) {
                    unlockedPhone = (phoneObj.sanitized_number && !phoneObj.sanitized_number.includes('*')) ? phoneObj.sanitized_number : phoneObj.raw_number;
                  }
                }
                
                if (unlockedPhone) return { text: unlockedPhone, color: 'text-emerald-600 font-bold', isUnlocked: true, hasRecord: true };
                
                const hasMaskedPhone = person.phone_numbers?.some((p: any) => 
                  (p.sanitized_number && p.sanitized_number.includes('*')) || 
                  (p.raw_number && p.raw_number.includes('*'))
                ) || (person.mobile_phone && person.mobile_phone.includes('*')) || (person.direct_phone && person.direct_phone.includes('*'));
                
                if (hasMaskedPhone || person.has_phone || person.has_direct_phone || person.mobile_phone || person.direct_phone || (person.phone_numbers && person.phone_numbers.length > 0)) {
                  if (revealPhone || runWaterfallPhone) return { text: '有记录，但本次未成功解锁', color: 'text-amber-600', isUnlocked: false, hasRecord: true };
                  return { text: '有记录 (未勾选解锁)', color: 'text-slate-500', isUnlocked: false, hasRecord: true };
                }
                return { text: '数据库中无电话', color: 'text-red-500', isUnlocked: false, hasRecord: false };
              };

              const emailInfo = getEmailInfo();
              const phoneInfo = getPhoneInfo();
              
              // Extract original name/title if available
              const originalName = candidate.originalData['name'] || candidate.originalData['姓名'] || candidate.originalData['Name'] || '';
              const originalTitle = candidate.originalData['position'] || candidate.originalData['职位'] || candidate.originalData['Title'] || '';
              const originalCompany = candidate.originalData['company'] || candidate.originalData['公司'] || candidate.originalData['Company'] || '';

              return (
                <div key={index} className="bg-white rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-all overflow-hidden flex flex-col">
                  {/* Card Header */}
                  <div className="p-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
                    <div className="flex items-center gap-2">
                      {candidate.status === 'pending' && <span className="w-2 h-2 rounded-full bg-slate-300 inline-block"></span>}
                      {candidate.status === 'processing' && <Loader2 className="w-4 h-4 text-indigo-500 animate-spin" />}
                      {candidate.status === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
                      {candidate.status === 'error' && <XCircle className="w-4 h-4 text-red-500" title={candidate.error} />}
                      <span className="text-xs font-medium text-slate-500">
                        {candidate.status === 'pending' ? '待处理' : 
                         candidate.status === 'processing' ? '处理中...' : 
                         candidate.status === 'success' ? '成功' : '失败'}
                      </span>
                    </div>
                    <a href={candidate.linkedinUrl} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:text-indigo-800 flex items-center gap-1 text-xs font-medium bg-indigo-50 px-2 py-1 rounded-md transition-colors">
                      <ExternalLink className="w-3 h-3" />
                      LinkedIn
                    </a>
                  </div>

                  {/* Card Body */}
                  <div className="p-5 flex-grow">
                    <div className="flex items-start gap-3 mb-4">
                      <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                        {person.photo_url ? (
                          <img src={person.photo_url} alt="Profile" className="w-10 h-10 rounded-full object-cover" referrerPolicy="no-referrer" />
                        ) : (
                          <User className="w-5 h-5" />
                        )}
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900 text-lg leading-tight mb-1">
                          {person.name || [person.first_name, person.last_name].filter(Boolean).join(' ') || originalName || '未知姓名'}
                        </h3>
                        <p className="text-sm text-slate-600 font-medium line-clamp-1" title={person.title || originalTitle}>
                          {person.title || originalTitle || '-'}
                        </p>
                        <p className="text-xs text-slate-500 line-clamp-1 mt-0.5" title={person.organization?.name || originalCompany}>
                          {person.organization?.name || originalCompany || '-'}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3 mt-5 bg-slate-50 rounded-lg p-3 border border-slate-100">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5">
                          <Mail className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                          <span className={`text-sm ${emailInfo.color} break-all`}>{emailInfo.text}</span>
                        </div>
                        {candidate.status === 'success' && !emailInfo.isUnlocked && (
                          <div className="flex gap-1 shrink-0">
                            {emailInfo.hasRecord && (
                              <button
                                onClick={() => handleSingleUnlock(index, 'email')}
                                disabled={unlockingStatus[index]?.email || unlockingStatus[index]?.waterfall_email}
                                className="text-xs px-2 py-1 bg-emerald-100 text-emerald-700 rounded hover:bg-emerald-200 transition-colors disabled:opacity-50"
                                title="解锁邮箱"
                              >
                                {unlockingStatus[index]?.email ? <Loader2 className="w-3 h-3 animate-spin" /> : '解锁'}
                              </button>
                            )}
                            <button
                              onClick={() => handleSingleUnlock(index, 'waterfall_email')}
                              disabled={unlockingStatus[index]?.email || unlockingStatus[index]?.waterfall_email}
                              className="text-xs px-2 py-1 bg-indigo-100 text-indigo-700 rounded hover:bg-indigo-200 transition-colors disabled:opacity-50"
                              title="深度获取邮箱 (Waterfall)"
                            >
                              {unlockingStatus[index]?.waterfall_email ? <Loader2 className="w-3 h-3 animate-spin" /> : '深度获取'}
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5">
                          <Phone className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                          <span className={`text-sm ${phoneInfo.color} break-all`}>{phoneInfo.text}</span>
                        </div>
                        {candidate.status === 'success' && !phoneInfo.isUnlocked && (
                          <div className="flex gap-1 shrink-0">
                            {phoneInfo.hasRecord && (
                              <button
                                onClick={() => handleSingleUnlock(index, 'phone')}
                                disabled={unlockingStatus[index]?.phone || unlockingStatus[index]?.waterfall_phone}
                                className="text-xs px-2 py-1 bg-emerald-100 text-emerald-700 rounded hover:bg-emerald-200 transition-colors disabled:opacity-50"
                                title="解锁电话"
                              >
                                {unlockingStatus[index]?.phone ? <Loader2 className="w-3 h-3 animate-spin" /> : '解锁'}
                              </button>
                            )}
                            <button
                              onClick={() => handleSingleUnlock(index, 'waterfall_phone')}
                              disabled={unlockingStatus[index]?.phone || unlockingStatus[index]?.waterfall_phone}
                              className="text-xs px-2 py-1 bg-indigo-100 text-indigo-700 rounded hover:bg-indigo-200 transition-colors disabled:opacity-50"
                              title="深度获取电话 (Waterfall)"
                            >
                              {unlockingStatus[index]?.waterfall_phone ? <Loader2 className="w-3 h-3 animate-spin" /> : '深度获取'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                    
                    {candidate.error && (
                      <div className="mt-3 text-xs text-red-500 bg-red-50 p-2 rounded-md border border-red-100">
                        错误: {candidate.error}
                      </div>
                    )}
                  </div>

                  {/* Original Data Expander */}
                  <div className="p-4 border-t border-slate-100 bg-slate-50/50">
                    <details className="group">
                      <summary className="text-xs font-medium text-slate-500 cursor-pointer hover:text-slate-700 flex items-center outline-none">
                        <span className="border-b border-dashed border-slate-400 pb-0.5">查看原始表格数据</span>
                      </summary>
                      <div className="mt-3 space-y-2 max-h-40 overflow-y-auto text-xs text-slate-600 pr-2 custom-scrollbar">
                        {Object.entries(candidate.originalData).map(([k, v]) => {
                          const displayVal = typeof v === 'object' ? JSON.stringify(v) : String(v || '');
                          if (!displayVal) return null;
                          return (
                            <div key={k} className="flex flex-col gap-0.5">
                              <span className="font-medium text-slate-700">{k}:</span>
                              <span className="text-slate-500 break-words whitespace-pre-wrap">{displayVal}</span>
                            </div>
                          );
                        })}
                      </div>
                    </details>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
