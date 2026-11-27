import { FormEvent, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, BarChart, Bar } from 'recharts';
import {
  Activity, AlertTriangle, ArrowRight, ArrowUpRight, Bell, BookOpen, Camera, Check,
  ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Clock, Download, Eye, FileCheck,
  FileText, Filter, LayoutDashboard, LockKeyhole, LogOut, MoreHorizontal, Plus, Search,
  Settings, Shield, ShieldAlert, ShieldCheck, Timer, Users, Video, Wifi, X, Menu,
  CalendarDays, Mail, UserPlus, Save, CheckCircle2, XCircle, ExternalLink, Award, TrendingUp, MessageSquare, ClipboardList
} from 'lucide-react';
import { authApi, adminApi, candidateApi, examApi, questionApi, feedbackApi, proctorApi, resultsApi } from './services/api';
import CandidatePortal from './CandidatePortal';
import CandidateActivation from './CandidateActivation';

type Role = 'Admin' | 'Candidate';
type ExamStatus = 'Published' | 'Draft' | 'Completed';
type Exam = { id:string | number; title:string; code:string; date:string; time:string; duration:number; candidates:number; status:ExamStatus };

type BackendExam = { id:string; title:string; code:string; status:string; duration_minutes:number; scheduled_at:string|null; candidate_count:number };

function mapBackendExam(row:BackendExam):Exam {
 const scheduled = row.scheduled_at ? new Date(row.scheduled_at) : null;
 const validDate = scheduled && !Number.isNaN(scheduled.getTime());
 return {
  id:row.id, title:row.title, code:row.code,
  date:validDate ? scheduled!.toLocaleDateString('en-US',{month:'short',day:'2-digit',year:'numeric'}) : 'Not scheduled',
  time:validDate ? scheduled!.toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'}) : '—',
  duration:row.duration_minutes, candidates:Number(row.candidate_count ?? 0),
  status:row.status.toLowerCase()==='published'?'Published':row.status.toLowerCase()==='completed'?'Completed':'Draft'
 };
}

function normalizeExamRows(response:any):Array<{id:string;title:string;code:string;status:string;duration_minutes:number;scheduled_at:string|null;candidate_count:number}> {
 const rows=Array.isArray(response)?response:Array.isArray(response?.items)?response.items:Array.isArray(response?.data)?response.data:[];
 return rows.map((row:any)=>({
  id:String(row.id ?? row.exam_id ?? ''),
  title:String(row.title ?? row.name ?? 'Untitled examination'),
  code:String(row.code ?? ''),
  status:String(row.status ?? 'draft'),
  duration_minutes:Number(row.duration_minutes ?? row.duration ?? 0),
  scheduled_at:row.scheduled_at ?? row.start_at ?? null,
  candidate_count:Number(row.candidate_count ?? 0)
 })).filter(row=>row.id && row.title);
}

function mapBackendCandidate(c:any):Candidate {
 const assigned=(c.assigned_exams||[]).find((item:any)=>item.status==='assigned') || (c.assigned_exams||[])[0];
 const isActive=Boolean(c.is_active);
 return {
  name:String(c.full_name||''), id:String(c.candidate_code||''), email:String(c.email||''),
  status:c.profile_status==='active'&&isActive?'Active':c.profile_status==='suspended'||!isActive?'Suspended':'Invited',
  score:'—', activity:c.created_at?new Date(c.created_at).toLocaleDateString():'—',
  mobile:c.mobile||'', department:c.department_name||'', departmentId:c.department_id||'',
  assignedExam:assigned?.title||'—', assignedExamId:assigned?.exam_id||'', assignedExamCount:Number(c.assigned_exam_count ?? (c.assigned_exams||[]).length),
  resultReviewed:false, userId:String(c.user_id||''), isActive
 };
}

type DashboardData = {
 total_candidates:number; active_exams:number; completed_exams:number;
 average_score:number; highest_score:number; highest_scorer:string|null;
 lowest_score:number; todays_exams:number; online_candidates:number;
 warnings_24h:number; cheating_flags:number;
 results_per_day:Array<{day:string;total:number;passed:number}>;
 average_score_by_exam:Array<{exam:string;score:number}>;
};
type Candidate = { name:string; id:string; email:string; status:string; score:string; activity:string; mobile?:string; department?:string; departmentId?:string; assignedExam?:string; assignedExamId?:string; assignedExamCount?:number; resultReviewed?:boolean; userId?:string; isActive?:boolean };
type BankQuestion = {id:string|number; text:string; options:string[]; correct:number; marks:number; difficulty:'Easy'|'Medium'|'Hard'};
type QuestionSet = {id:string|number; title:string; category:string; count:number; updated:string; description?:string; questions?:BankQuestion[]};
type AlertItem = { id:number; title:string; subject:string; severity:'High'|'Medium'|'Low'; time:string; state:'Pending'|'Reviewed'|'Dismissed' };
type ModalState = {kind:string; title:string; data?:any} | null;

const defaultExams:Exam[] = [
 {id:1,title:'Graduate Engineering Assessment',code:'GEA-2026-014',date:'Nov 28, 2026',time:'10:00 AM',duration:90,candidates:248,status:'Published'},
 {id:2,title:'Software Developer Screening',code:'SDS-2026-021',date:'Nov 29, 2026',time:'02:00 PM',duration:60,candidates:126,status:'Published'},
 {id:3,title:'Data Analytics Certification',code:'DAC-2026-008',date:'Dec 02, 2026',time:'11:30 AM',duration:120,candidates:84,status:'Draft'},
 {id:4,title:'Campus Placement – Aptitude',code:'CPA-2026-032',date:'Nov 20, 2026',time:'09:00 AM',duration:45,candidates:312,status:'Completed'}
];
const defaultCandidates:Candidate[] = [
 {name:'Ananya Sharma',id:'AN-24081',email:'ananya.sharma@email.com',status:'Completed',score:'98%',activity:'Nov 28, 10:12 AM'},
 {name:'Rahul Mehta',id:'RM-24082',email:'rahul.mehta@email.com',status:'In progress',score:'—',activity:'Nov 28, 10:16 AM'},
 {name:'Priya Reddy',id:'PR-24083',email:'priya.reddy@email.com',status:'Flagged',score:'72%',activity:'Nov 28, 10:21 AM'},
 {name:'Arjun Nair',id:'AR-24084',email:'arjun.nair@email.com',status:'Not started',score:'—',activity:'—'},
 {name:'Sneha Kapoor',id:'SK-24085',email:'sneha.kapoor@email.com',status:'Completed',score:'94%',activity:'Nov 28, 10:08 AM'}
];
const defaultAlerts:AlertItem[] = [
 {id:1,title:'Multiple faces detected',subject:'Priya Reddy · GEA-2026-014',severity:'High',time:'2 min ago',state:'Pending'},
 {id:2,title:'Candidate left camera view',subject:'Rahul Mehta · GEA-2026-014',severity:'Medium',time:'5 min ago',state:'Pending'},
 {id:3,title:'Tab switch detected',subject:'Vikram Rao · SDS-2026-021',severity:'Medium',time:'8 min ago',state:'Pending'},
 {id:4,title:'Camera permission interrupted',subject:'Kavya Iyer · GEA-2026-014',severity:'Low',time:'12 min ago',state:'Pending'}
];
const adminNav:any[] = [['Dashboard',LayoutDashboard],['Candidates',Users],['Question Bank',BookOpen],['Exams',BookOpen],['Results',Award],['Feedback',MessageSquare],['Live Monitoring',Video],['Audit Logs',ClipboardList],['Reports',Activity]];
const seedQuestions:QuestionSet[] = [
 {id:1,title:'Engineering fundamentals',category:'Technical',count:3,updated:'Nov 24, 2026',description:'Core programming, databases and software engineering concepts.',questions:[
  {id:101,text:'Which of the following is a Python web framework?',options:['FastAPI','React','PostgreSQL','Docker'],correct:0,marks:1,difficulty:'Easy'},
  {id:102,text:'Which SQL command retrieves records from a table?',options:['INSERT','SELECT','UPDATE','DELETE'],correct:1,marks:1,difficulty:'Easy'},
  {id:103,text:'Which data structure follows the FIFO principle?',options:['Stack','Tree','Queue','Graph'],correct:2,marks:2,difficulty:'Medium'}]},
 {id:2,title:'Aptitude essentials',category:'Aptitude',count:2,updated:'Nov 22, 2026',description:'Quantitative aptitude and logical reasoning questions.',questions:[
  {id:201,text:'A product costs ₹800 after a 20% discount. What was its original price?',options:['₹900','₹960','₹1,000','₹1,200'],correct:2,marks:1,difficulty:'Easy'},
  {id:202,text:'Find the next number: 2, 6, 12, 20, 30, __',options:['36','40','42','44'],correct:2,marks:2,difficulty:'Medium'}]},
 {id:3,title:'Data analytics',category:'Technical',count:2,updated:'Nov 20, 2026',description:'Foundational analytics, SQL and data interpretation.',questions:[
  {id:301,text:'Which measure is most affected by extreme outliers?',options:['Median','Mode','Mean','Quartile'],correct:2,marks:1,difficulty:'Easy'},
  {id:302,text:'Which SQL clause filters aggregated groups?',options:['WHERE','ORDER BY','GROUP BY','HAVING'],correct:3,marks:2,difficulty:'Medium'}]}
];

function readStore<T>(key:string, fallback:T):T { try { const value=localStorage.getItem(key); return value?JSON.parse(value) as T:fallback; } catch { return fallback; } }
function Badge({children,tone='gray'}:{children:any;tone?:string}) { return <span className={'badge '+tone}>{children}</span>; }
function Metric({label,value,change,icon:Icon,tone='blue'}:any) { return <div className="metric-card"><div className="metric-top"><span>{label}</span><span className={'metric-icon '+tone}><Icon size={18}/></span></div><div className="metric-value">{value}</div><div className="metric-foot"><span className="positive"><ArrowUpRight size={13}/>{change}</span><span>vs last month</span></div></div>; }

export default function App() {
 const [role,setRole]=useState<Role>('Admin');
 const [authenticated,setAuthenticated]=useState(false);
 const [loginRole,setLoginRole]=useState<Role>('Admin');
 const [loginEmail,setLoginEmail]=useState('');
 const [loginPassword,setLoginPassword]=useState('');
 const [showLoginPassword,setShowLoginPassword]=useState(false);
 const [loginError,setLoginError]=useState('');
 const [page,setPage]=useState('Dashboard');
 const [exams,setExams]=useState<Exam[]>([]);
 const [dashboardData,setDashboardData]=useState<DashboardData|null>(null);
 const [feedbackItems,setFeedbackItems]=useState<any[]>([]);
 const [feedbackLoading,setFeedbackLoading]=useState(false);
 const [monitorSessions,setMonitorSessions]=useState<any[]>([]);
 const [monitorLoading,setMonitorLoading]=useState(false);
 const [auditItems,setAuditItems]=useState<any[]>([]);
 const [auditLoading,setAuditLoading]=useState(false);
 const [reportData,setReportData]=useState<any|null>(null);
 const [reportLoading,setReportLoading]=useState(false);
 const [reportResults,setReportResults]=useState<any[]>([]);
 const [adminResults,setAdminResults]=useState<any[]>([]);
 const [resultsLoading,setResultsLoading]=useState(false);
 const [candidates,setCandidates]=useState<Candidate[]>([]);
 const [candidateExams,setCandidateExams]=useState<Array<{id:string;title:string;code:string;status:string;duration_minutes:number;scheduled_at:string|null}>>([]);
 const [candidateDepartments,setCandidateDepartments]=useState<Array<{id:string;name:string;description?:string|null;is_active:boolean}>>([]);
  const [questionSets,setQuestionSets]=useState<QuestionSet[]>([]);
 const [alerts,setAlerts]=useState<AlertItem[]>(()=>readStore('tg_alerts',defaultAlerts));
 const [search,setSearch]=useState(''); const [filter,setFilter]=useState('All');
 const [modal,setModal]=useState<ModalState>(null); const [notice,setNotice]=useState('');
 const [workspaceOpen,setWorkspaceOpen]=useState(false); const [profileOpen,setProfileOpen]=useState(false); const [notificationsOpen,setNotificationsOpen]=useState(false); const [globalSearch,setGlobalSearch]=useState('');
 const [candidateStep,setCandidateStep]=useState(0); const [selectedExam,setSelectedExam]=useState('Graduate Engineering Assessment');
 const [answers,setAnswers]=useState<Record<number,string>>({}); const [seconds,setSeconds]=useState(3599); const [cameraStatus,setCameraStatus]=useState<'idle'|'ready'|'denied'>('idle');
 const [settings,setSettings]=useState(()=>readStore('tg_settings',{organization:'TekGenie',email:'support@tekgenie.com',webcam:true,microphone:true,fullscreen:true,tab:true,evidence:true}));
 const nav=adminNav;
 const filteredExams=useMemo(()=>exams.filter(e=>(e.title+' '+e.code+' '+e.status).toLowerCase().includes(search.toLowerCase())&&(filter==='All'||e.status===filter)),[exams,search,filter]);
 const filteredCandidates=useMemo(()=>candidates.filter(c=>(c.name+' '+c.id+' '+c.email+' '+c.status).toLowerCase().includes(search.toLowerCase())&&(filter==='All'||c.status===filter)),[candidates,search,filter]);
 useEffect(()=>{
  if (window.location.pathname === '/activate') return;
  authApi.me().then(user=>{
   const mappedRole = user.roles.includes('admin') ? 'Admin'
    : 'Candidate';
   setRole(mappedRole);setLoginRole(mappedRole);setAuthenticated(true);
   go(mappedRole==='Candidate'?'Candidate home':'Dashboard');
  }).catch(()=>authApi.clear());
 },[]);
 useEffect(()=>{
  if(!authenticated || role!=='Admin') return;
   let cancelled=false;
   examApi.list().then((rows:any[])=>{
    if(!cancelled) setExams(rows.map((row:any)=>mapBackendExam(row as BackendExam)));
   }).catch(err=>{
    if(!cancelled) notify(err instanceof Error?err.message:'Unable to load examinations from backend');
   });
   return ()=>{cancelled=true};
  },[authenticated,role,page]);
 useEffect(()=>{
  if(!authenticated || role!=='Admin' || page!=='Dashboard') return;
  let cancelled=false;
  adminApi.dashboard().then((data:any)=>{
   if(!cancelled) setDashboardData(data as DashboardData);
  }).catch(err=>{
   if(!cancelled) {
    setDashboardData(null);
    notify(err instanceof Error?err.message:'Unable to load dashboard data from PostgreSQL');
   }
  });
  return ()=>{cancelled=true};
 },[authenticated,role,page]);
 useEffect(()=>{
  if(!authenticated || role!=='Admin' || page!=='Candidates') return;
  let cancelled=false;
  Promise.all([candidateApi.list({page:1,page_size:100}),candidateApi.departments(),candidateApi.exams()])
   .then(([candidateResult,departmentRows,examResponse])=>{
    const examRows=normalizeExamRows(examResponse);
    if(cancelled)return;
    setCandidates(candidateResult.items.map(mapBackendCandidate));
    setCandidateDepartments(departmentRows);setCandidateExams(examRows);
   }).catch(err=>notify(err instanceof Error?err.message:'Unable to load candidates from backend'));
  return ()=>{cancelled=true};
 },[authenticated,role,page]);
 useEffect(()=>{
  if(!authenticated || role!=='Admin' || page!=='Results') return;
  let cancelled=false; setResultsLoading(true);
  resultsApi.list().then(rows=>{if(!cancelled)setAdminResults(Array.isArray(rows)?rows:[]);})
   .catch(err=>{if(!cancelled){setAdminResults([]);notify(err instanceof Error?err.message:'Unable to load examination results from PostgreSQL');}})
   .finally(()=>{if(!cancelled)setResultsLoading(false);});
  return ()=>{cancelled=true};
 },[authenticated,role,page]);
 useEffect(()=>{
  if(!authenticated || role!=='Admin' || page!=='Feedback') return;
  let cancelled=false; setFeedbackLoading(true);
  feedbackApi.list().then(rows=>{if(!cancelled)setFeedbackItems(rows);})
   .catch(err=>{if(!cancelled)notify(err instanceof Error?err.message:'Unable to load feedback from PostgreSQL');})
   .finally(()=>{if(!cancelled)setFeedbackLoading(false);});
  return ()=>{cancelled=true};
 },[authenticated,role,page]);
 useEffect(()=>{
  if(!authenticated || role!=='Admin' || !['Live Monitoring','Live monitoring'].includes(page)) return;
  let cancelled=false;
  const loadSessions=()=>{
   proctorApi.sessions().then(rows=>{if(!cancelled)setMonitorSessions(rows);})
    .catch(err=>{if(!cancelled)notify(err instanceof Error?err.message:'Unable to load proctor sessions from PostgreSQL');})
    .finally(()=>{if(!cancelled)setMonitorLoading(false);});
  };
  setMonitorLoading(true); loadSessions();
  const interval=window.setInterval(loadSessions,10000);
  return ()=>{cancelled=true;window.clearInterval(interval)};
 },[authenticated,role,page]);
 useEffect(()=>{
  if(!authenticated || role!=='Admin' || page!=='Audit Logs') return;
  let cancelled=false; setAuditLoading(true);
  adminApi.auditLogs(200).then(rows=>{if(!cancelled)setAuditItems(rows);})
   .catch(err=>{if(!cancelled)notify(err instanceof Error?err.message:'Unable to load audit logs from PostgreSQL');})
   .finally(()=>{if(!cancelled)setAuditLoading(false);});
  return ()=>{cancelled=true};
 },[authenticated,role,page]);
 useEffect(()=>{
  if(!authenticated || role!=='Admin' || !['Reports','Reports & analytics'].includes(page)) return;
  let cancelled=false; setReportLoading(true);
  Promise.all([resultsApi.summary(),resultsApi.list()])
   .then(([summary,rows])=>{if(!cancelled){setReportData(summary);setReportResults(rows);}})
   .catch(err=>{if(!cancelled)notify(err instanceof Error?err.message:'Unable to load reports from PostgreSQL');})
   .finally(()=>{if(!cancelled)setReportLoading(false);});
  return ()=>{cancelled=true};
 },[authenticated,role,page]);
 useEffect(()=>{
  if(!authenticated || role!=='Admin' || page!=='Question Bank') return;
  let cancelled=false;
  questionApi.list({}).then((rows:any[])=>{
   if(cancelled)return;
   const grouped=new Map<string,QuestionSet>();
   for(const row of rows){
    const subject=String(row.subject||'General');
    if(!grouped.has(subject)) grouped.set(subject,{id:subject,title:subject,category:subject,count:0,updated:row.updated_at?new Date(row.updated_at).toLocaleDateString():'Recently',description:`Questions stored in the ${subject} subject repository.`,questions:[]});
    const group=grouped.get(subject)!;
    const options=Array.isArray(row.options)?row.options:[];
    const correctId=String(row.correct_answer?.option_id??'');
    const correctIndex=Math.max(0,options.findIndex((option:any)=>String(option.id)===correctId));
    group.questions!.push({id:String(row.id),text:String(row.prompt||''),options:options.map((option:any)=>String(option.text||'')),correct:correctIndex,marks:Number(row.marks||1),difficulty:(String(row.difficulty||'easy').charAt(0).toUpperCase()+String(row.difficulty||'easy').slice(1)) as BankQuestion['difficulty']});
    group.count=group.questions!.length;
   }
   setQuestionSets(Array.from(grouped.values()));
  }).catch(error=>{if(!cancelled)notify(error instanceof Error?`Unable to load Question Bank: ${error.message}`:'Unable to load Question Bank');});
  return ()=>{cancelled=true};
 },[authenticated,role,page]);
 useEffect(()=>localStorage.setItem('tg_alerts',JSON.stringify(alerts)),[alerts]);
 useEffect(()=>localStorage.setItem('tg_settings',JSON.stringify(settings)),[settings]);
 function notify(s:string){setNotice(s);window.setTimeout(()=>setNotice(''),3000)}
 function go(p:string){setPage(p);setSearch('');setFilter('All');setWorkspaceOpen(false);setProfileOpen(false);setNotificationsOpen(false)}
 async function loadCandidateExams(){
  try{
   const response=await candidateApi.exams();
   const rows=normalizeExamRows(response);
   setCandidateExams(rows);
   if(rows.length===0) notify('No exams were returned by the backend. Check GET /api/v1/admin/exams in Swagger.');
   return rows;
  }catch(error){
   notify(error instanceof Error?`Unable to load exam options: ${error.message}`:'Unable to load exam options');
   setCandidateExams([]);
   return [];
  }
 }
 function openCandidateInvite(){
  setModal({kind:'candidate',title:'Invite candidate'});
  void loadCandidateExams();
 }
 async function handleLogin(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  setLoginError('');
  const emailValue=loginEmail.trim();
  const emailPattern=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if(!emailPattern.test(emailValue)){setLoginError('Enter a valid work email address.');return;}
  if(!loginPassword){setLoginError('Enter your password.');return;}
  try {
   const result = await authApi.login({
     email: loginEmail.trim().toLowerCase(),
     password: loginPassword,
     organization_slug: 'tekgenie-demo'
    });
    const mappedRole:Role = result.user.roles.includes('admin') ? 'Admin' : 'Candidate';
    setRole(mappedRole); setLoginRole(mappedRole);
    setAuthenticated(true);
   go(mappedRole==='Candidate'?'Candidate home':'Dashboard');
   setCandidateStep(0);
   setCameraStatus('idle');
  } catch (error) {
   setLoginError(error instanceof Error ? error.message : 'Unable to sign in');
  }
 }
 async function signOut(){
  try { await authApi.logout(); }
  finally {
   setAuthenticated(false);setLoginError('');setLoginPassword('');
   setLoginRole('Admin');setLoginEmail('');setRole('Admin');setPage('Dashboard');
  }
 }
 async function changeOwnPassword(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  const fd=new FormData(e.currentTarget);
  const current=String(fd.get('current_password')||'');
  const next=String(fd.get('new_password')||'');
  const confirm=String(fd.get('confirm_password')||'');
  if(!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,12}$/.test(next)){notify('New password must be 8–12 characters and include uppercase, lowercase, number, and special character.');return;}
  if(next!==confirm){notify('New passwords do not match.');return;}
  try{
   const result=await authApi.changePassword(current,next);
   authApi.clear(); setModal(null); setAuthenticated(false); setLoginPassword(''); setRole('Admin'); setPage('Dashboard');
   notify(result.message||'Password changed. Please sign in again.');
  }catch(error){notify(error instanceof Error?error.message:'Unable to change password');}
 }
 function switchRole(r:Role){setRole(r);go(r==='Candidate'?'Candidate home':'Dashboard');setCandidateStep(0);setCameraStatus('idle')}
 async function createExam(e:FormEvent<HTMLFormElement>){
   e.preventDefault();
   const fd=new FormData(e.currentTarget);
   const title=String(fd.get('title')||'').trim();
   const duration=Number(fd.get('duration')||60);
   const date=String(fd.get('date')||'').trim();
   const time=String(fd.get('time')||'10:00').trim();
   if(title.length<3){notify('Examination title must contain at least 3 characters');return;}
   const code='TG-'+new Date().toISOString().replace(/[-:T.Z]/g,'').slice(0,14);
   let scheduled_at:string|null=null;
   if(date){
    const parsed=new Date(`${date}T${time || '10:00'}:00`);
    if(Number.isNaN(parsed.getTime())){notify('Please enter a valid examination date and time');return;}
    scheduled_at=parsed.toISOString();
   }
   try{
    const created:any=await examApi.create({title,code,duration_minutes:duration,scheduled_at,pass_percentage:40});
    const rows=await examApi.list();
    setExams((normalizeExamRows(rows) as any[]).map(row=>mapBackendExam(row as BackendExam)));
    const candidateRows=await candidateApi.exams();
    setCandidateExams(normalizeExamRows(candidateRows));
    setModal({kind:'examBuilder',title:'Add questions to examination',data:{examId:String(created.id),examTitle:title,code}});
    notify('Draft created. Add questions manually or import a file.');
   }catch(error){notify(error instanceof Error?error.message:'Unable to create examination');}
  }
 async function addExamQuestion(e:FormEvent<HTMLFormElement>, examId:string){
  e.preventDefault(); const fd=new FormData(e.currentTarget);
  const prompt=String(fd.get('prompt')||'').trim();
  const options=['A','B','C','D'].map((letter)=>String(fd.get(`option_${letter}`)||'').trim());
  const answer=String(fd.get('correct_answer')||'A');
  const marks=Number(fd.get('marks')||1);
  if(prompt.length<5 || options.some(value=>!value)){notify('Enter a question and all four answer options.');return;}
  if(!Number.isFinite(marks)||marks<=0||marks>100){notify('Marks must be greater than 0 and no more than 100.');return;}
  try{
   const form=e.currentTarget;
   await examApi.createQuestion(examId,{subject:String(fd.get('subject')||'General'),topic:String(fd.get('topic')||'')||null,prompt,question_type:'mcq',options:options.map((text,index)=>({id:'ABCD'[index],text})),correct_answer:{option_id:answer},difficulty:String(fd.get('difficulty')||'easy').toLowerCase(),marks,explanation:String(fd.get('explanation')||'')||null});
   notify('Question created and added to this examination.'); form.reset(); return true;
  }catch(error){notify(error instanceof Error?error.message:'Unable to add question to examination');}
 }
 async function importExamQuestionFile(examId:string,file:File,confirm=false){
  try{
   const result:any=await examApi.importQuestions(examId,file,confirm);
   if(!confirm){notify(`Preview: ${result.valid} valid, ${result.invalid} invalid. Review the import summary before confirming.`);return result;}
   notify(`Import complete: ${result.created} questions added; ${result.invalid} invalid rows skipped.`);return result;
  }catch(error){notify(error instanceof Error?error.message:'Unable to import questions');throw error;}
 }
 async function addCandidate(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  const fd=new FormData(e.currentTarget);
  const name=String(fd.get('name')||'').trim();
  const email=String(fd.get('email')||'').trim().toLowerCase();
  const candidateId=String(fd.get('candidateId')||'').trim();
  const password=String(fd.get('password')||'');
  const mobile=String(fd.get('mobile')||'').trim();
  const departmentName=String(fd.get('department')||'').trim();
  const examId=String(fd.get('exam')||'').trim();
  if(!name||!email||!candidateId||password.length<12){notify('Enter all required fields. Temporary password must be at least 12 characters.');return}
  try {
   let departmentId:string|undefined;
   if(departmentName){
    let department=candidateDepartments.find(d=>d.name.toLowerCase()===departmentName.toLowerCase());
    if(!department){department=await candidateApi.createDepartment({name:departmentName});setCandidateDepartments(prev=>[...prev,department!]);}
    departmentId=department.id;
   }
   // STEP 1: Create the candidate. The backend returns the candidate UUID as user_id.
   const created:any = await candidateApi.create({
    full_name:name,
    email,
    candidate_code:candidateId,
    password,
    mobile:mobile||null,
    department_id:departmentId,
    exam_id:examId||undefined
   });

   // STEP 2: Refresh the list even if invitation delivery later fails.
   await refreshCandidates();

   const userId = String(created?.user_id ?? created?.data?.user_id ?? '').trim();
   if(!userId){
    setModal(null);
    notify('Candidate was created, but the API response did not contain user_id. Invitation was not sent.');
    return;
   }

   // STEP 3: Create the invitation and send it through the configured email service.
   try{
    const invitation:any = await candidateApi.invite(userId);
    setModal(null);
    if(invitation?.email_sent === true){
     notify(`Candidate created and invitation email sent to ${email}.`);
    }else if(String(invitation?.delivery_mode||'').toLowerCase()==='console'){
     notify('Candidate created. Email was not sent: console mode is enabled. Check the backend terminal for the activation URL.');
    }else{
     notify(`Candidate created, but email delivery is not confirmed. ${invitation?.message||'Check backend email configuration.'}`);
    }
   }catch(inviteError){
    setModal(null);
    notify(`Candidate created, but invitation delivery failed: ${inviteError instanceof Error?inviteError.message:'Email delivery error'}. Use the Send invitation action to retry.`);
   }
  } catch(error){notify(error instanceof Error?error.message:'Unable to create candidate')}
 }
 async function assignCandidateExams(e:FormEvent<HTMLFormElement>){
  e.preventDefault(); const candidate=modal?.data as Candidate|undefined; if(!candidate?.userId)return;
  const fd=new FormData(e.currentTarget); const examIds=fd.getAll('exam_ids').map(String).filter(Boolean);
  if(!examIds.length){notify('Select at least one examination.');return;}
  const from=String(fd.get('available_from')||'').trim(); const until=String(fd.get('available_until')||'').trim();
  if(from&&until&&new Date(until)<=new Date(from)){notify('Deadline must be later than the available-from time.');return;}
  try{const result=await candidateApi.assignExams(candidate.userId,{exam_ids:examIds,available_from:from?new Date(from).toISOString():null,available_until:until?new Date(until).toISOString():null,attempt_limit:Number(fd.get('attempt_limit')||1),notify_email:fd.get('notify_email')==='on',notify_in_app:fd.get('notify_in_app')==='on'});await refreshCandidates();setModal(null);notify(`${result.created} examination assignment(s) created. Email delivery: ${result.email_notifications?.filter((x:any)=>x.sent).length||0}/${result.created}.`);}catch(error){notify(error instanceof Error?error.message:'Unable to assign examinations');}
 }
 async function refreshCandidates(){
  const result=await candidateApi.list({page:1,page_size:500});
  setCandidates(result.items.map(mapBackendCandidate));
 }
 async function saveCandidateEdit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  const d=modal?.data as Candidate|undefined;
  if(!d?.userId)return;
  const fd=new FormData(e.currentTarget);
  const departmentId=String(fd.get('department_id')||'').trim();
  const examId=String(fd.get('exam_id')||'').trim();
  try{
   await candidateApi.update(d.userId,{
    full_name:String(fd.get('full_name')||'').trim(),
    email:String(fd.get('email')||'').trim().toLowerCase(),
    mobile:String(fd.get('mobile')||'').trim()||null,
    department_id:departmentId||null,
    exam_id:examId||null,
   });
   await refreshCandidates();
   setModal(null);
   notify('Candidate details and examination assignment updated in PostgreSQL.');
  }catch(error){notify(error instanceof Error?error.message:'Unable to update candidate');}
 }
 async function resetCandidatePassword(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  const d=modal?.data as Candidate|undefined;
  if(!d?.userId)return;
  const fd=new FormData(e.currentTarget);
  const password=String(fd.get('new_password')||'');
  const confirm=String(fd.get('confirm_password')||'');
  if(password.length<12){notify('Password must contain at least 12 characters.');return;}
  if(password!==confirm){notify('Passwords do not match.');return;}
  try{
   await candidateApi.resetPassword(d.userId,password);
   setModal(null);
   notify('Candidate password reset successfully.');
  }catch(error){notify(error instanceof Error?error.message:'Unable to reset password');}
 }
 async function toggleCandidate(candidate:Candidate){
  if(!candidate.userId)return;
  const enable=!candidate.isActive;
  if(!window.confirm(`${enable?'Enable':'Disable'} ${candidate.name}?`))return;
  try{
   await candidateApi.update(candidate.userId,{is_active:enable,profile_status:enable?'active':'suspended'});
   await refreshCandidates();
   notify(`Candidate ${enable?'enabled':'disabled'} successfully.`);
  }catch(error){notify(error instanceof Error?error.message:'Unable to update candidate status');}
 }
 async function permanentlyDeleteCandidate(candidate:Candidate){
  if(!candidate.userId)return;
  if(!window.confirm(`Permanently delete ${candidate.name}? This cannot be undone. Candidates with examination history cannot be permanently deleted.`))return;
  try{
   await candidateApi.permanentlyDelete(candidate.userId);
   await refreshCandidates();
   notify('Candidate permanently deleted.');
  }catch(error){notify(error instanceof Error?error.message:'Unable to delete candidate');}
 }
 async function deactivateCandidate(candidate:Candidate){
  if(!candidate.userId)return;
  if(!window.confirm(`Deactivate candidate ${candidate.name}?`))return;
  try{
   await candidateApi.deactivate(candidate.userId);
   const result=await candidateApi.list({page:1,page_size:100});
   setCandidates(result.items.map(mapBackendCandidate));
   notify('Candidate deactivated');
  }catch(error){notify(error instanceof Error?error.message:'Unable to deactivate candidate')}
 }
 async function sendCandidateInvite(candidate:Candidate){
  if(!candidate.userId){notify('Candidate user ID is missing.');return;}
  try{
   const invitation:any=await candidateApi.invite(candidate.userId);
   if(invitation?.email_sent===true){
    notify(`Invitation email sent to ${candidate.email}.`);
   }else if(String(invitation?.delivery_mode||'').toLowerCase()==='console'){
    notify('Invitation created, but no email was sent. Check the backend terminal for the activation URL.');
   }else{
    notify(invitation?.message||'Invitation created, but email delivery is not confirmed.');
   }
  }catch(error){notify(error instanceof Error?error.message:'Unable to send candidate invitation')}
 }
 async function importCandidatesCsv(file:File){
  try{
   const result:any=await candidateApi.importCsv(file);
   const refreshed=await candidateApi.list({page:1,page_size:100});
   setCandidates(refreshed.items.map(mapBackendCandidate));
   notify(`CSV import complete: ${result.created} created, ${result.skipped} skipped, ${result.errors.length} row errors`);
  }catch(error){notify(error instanceof Error?error.message:'CSV import failed')}
 }
 function addQuestionSet(e:FormEvent<HTMLFormElement>){e.preventDefault();const fd=new FormData(e.currentTarget);setQuestionSets(prev=>[{id:Date.now(),title:String(fd.get('title')),category:String(fd.get('category')),count:0,updated:'Today',description:String(fd.get('description')||''),questions:[]},...prev]);setModal(null);notify('Question set created. Open its details to add questions')}
 async function saveBankQuestion(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  const fd=new FormData(e.currentTarget);
  const setId=String(fd.get('setId')||'General');
  const qid=String(fd.get('questionId')||'');
  const target=questionSets.find(s=>String(s.id)===setId) || {id:setId,title:String(fd.get('setTitle')||setId),category:setId,count:0,updated:'Today',questions:[]};
  if(!target)return;
  const text=String(fd.get('text')||'').trim();
  const options=[0,1,2,3].map(i=>String(fd.get('option'+i)||'').trim());
  const correct=Number(fd.get('correct'));
  const marks=Number(fd.get('marks'));
  const difficulty=String(fd.get('difficulty')) as BankQuestion['difficulty'];
  const selectedExamId=String(fd.get('examId')||'').trim();

  // Match the FastAPI QuestionCreateIn validation before sending the request.
  if(text.length < 5){
   notify('Question text must contain at least 5 characters.');
   return;
  }
  if(options.some(option=>!option)){
   notify('Please enter all four answer options.');
   return;
  }
  if(!Number.isFinite(marks) || marks <= 0 || marks > 100){
   notify('Marks must be greater than 0 and no more than 100.');
   return;
  }
  if(!Number.isInteger(correct) || correct < 0 || correct > 3){
   notify('Please select a valid correct answer.');
   return;
  }

  const question:BankQuestion={id:qid,text,options,correct,marks,difficulty};
  const list=target.questions||[];
  const exists=Boolean(qid) && list.some(q=>String(q.id)===qid);
  let assignmentMessage='';
  try{
   const payload={
    subject:target.category || 'General',
    topic:target.title,
    prompt:text,
    question_type:'mcq',
    options:options.map((option,index)=>({id:String.fromCharCode(65+index),text:option})),
    correct_answer:{option_id:String.fromCharCode(65+correct)},
    difficulty:difficulty.toLowerCase(),
    marks
   };
   let saved:any;
   if(exists){
    saved=await questionApi.update(qid,payload);
   }else{
    saved=await questionApi.create(payload);
   }
   if(selectedExamId && !exists){
    await examApi.attachQuestion(selectedExamId,{question_id:String(saved.id),position:list.length+1});
    const selectedExam=exams.find((exam:any)=>String(exam.id)===selectedExamId);
    assignmentMessage=selectedExam?` and assigned to ${selectedExam.title}`:' and assigned to the selected examination';
   }
   const rows:any[]=await questionApi.list({});
   const grouped=new Map<string,QuestionSet>();
   for(const row of rows){
    const subject=String(row.subject||'General');
    if(!grouped.has(subject))grouped.set(subject,{id:subject,title:subject,category:subject,count:0,updated:'Recently',questions:[]});
    const group=grouped.get(subject)!;const opts=Array.isArray(row.options)?row.options:[];
    const answer=String(row.correct_answer?.option_id??'');
    group.questions!.push({id:String(row.id),text:String(row.prompt||''),options:opts.map((o:any)=>String(o.text||'')),correct:Math.max(0,opts.findIndex((o:any)=>String(o.id)===answer)),marks:Number(row.marks||1),difficulty:(String(row.difficulty||'easy').charAt(0).toUpperCase()+String(row.difficulty||'easy').slice(1)) as BankQuestion['difficulty']});group.count=group.questions!.length;
   }
   const nextGroups=Array.from(grouped.values());setQuestionSets(nextGroups);
   const updatedSet=nextGroups.find(group=>group.id===target.category)||nextGroups[0];
   setModal(updatedSet?{kind:'questionSetDetails',title:updatedSet.title,data:updatedSet}:null);
   notify(`Question ${exists?'updated':'created'} in PostgreSQL${assignmentMessage}`);
  }catch(error){
   notify(error instanceof Error?error.message:'Unable to save or assign question');
  }
 }
 async function deleteBankQuestion(setId:string|number,qid:string|number){const target=questionSets.find(s=>s.id===setId);if(!target)return;try{await questionApi.deactivate(String(qid));const rows:any[]=await questionApi.list({});const questions=rows.filter(row=>String(row.subject||'General')===String(target.category));const updatedSet={...target,questions:questions.map((row:any)=>({id:String(row.id),text:String(row.prompt||''),options:(row.options||[]).map((o:any)=>String(o.text||'')),correct:Math.max(0,(row.options||[]).findIndex((o:any)=>String(o.id)===String(row.correct_answer?.option_id))),marks:Number(row.marks||1),difficulty:(String(row.difficulty||'easy').charAt(0).toUpperCase()+String(row.difficulty||'easy').slice(1)) as BankQuestion['difficulty']})),count:questions.length};setQuestionSets(prev=>questions.length?prev.map(group=>String(group.id)===String(setId)?updatedSet:group):prev.filter(group=>group.id!==setId));if(questions.length)setModal({kind:'questionSetDetails',title:updatedSet.title,data:updatedSet});else setModal(null);notify('Question archived in PostgreSQL');}catch(error){notify(error instanceof Error?error.message:'Unable to archive question')}}
 function deleteQuestionSet(setId:number){setQuestionSets(prev=>prev.filter(s=>s.id!==setId));setModal(null);notify('Question set deleted')}
 function updateQuestionSet(e:FormEvent<HTMLFormElement>){e.preventDefault();const fd=new FormData(e.currentTarget);const id=Number(fd.get('id'));const target=questionSets.find(s=>s.id===id);if(!target)return;const updatedSet={...target,title:String(fd.get('title')),category:String(fd.get('category')),description:String(fd.get('description')),updated:'Today'};setQuestionSets(prev=>prev.map(s=>s.id===id?updatedSet:s));setModal({kind:'questionSetDetails',title:updatedSet.title,data:updatedSet});notify('Question set details updated')}
 async function testCamera(){try{const stream=await navigator.mediaDevices.getUserMedia({video:true,audio:false});stream.getTracks().forEach(t=>t.stop());setCameraStatus('ready');notify('Camera permission verified')}catch{setCameraStatus('denied');notify('Camera permission was not granted')}}
 function downloadCsv(filename:string,rows:string[][]){const csv=rows.map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\n');const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url);notify('CSV report downloaded')}
 function updateAlert(id:number,state:AlertItem['state']){setAlerts(prev=>prev.map(a=>a.id===id?{...a,state}:a));setModal(null);notify(`Alert marked ${state.toLowerCase()}`)}
 const pendingAlerts=alerts.filter(a=>a.state==='Pending').length;
 const showModal=(kind:string,title:string,data?:any)=>setModal({kind,title,data});
 const sidebarNav=role!=='Candidate';
 if (window.location.pathname === '/activate') return <CandidateActivation />;
  if(!authenticated) return <LoginScreen email={loginEmail} setEmail={setLoginEmail} password={loginPassword} setPassword={setLoginPassword} showPassword={showLoginPassword} setShowPassword={setShowLoginPassword} error={loginError} onSubmit={handleLogin}/>;
 return <div className={`app ${role==='Candidate'?'candidate-app':''}`}>
  {sidebarNav&&<aside className="sidebar"><div className="brand"><div className="brand-symbol">T</div><div><b>TekGenie</b><small>PROCTOR</small></div><button className="icon-btn mobile-menu" onClick={()=>notify('Use the navigation links to switch sections')}><Menu/></button></div>
   <button className="workspace workspace-button" onClick={()=>setWorkspaceOpen(v=>!v)}><div className="workspace-logo">TG</div><div><b>TekGenie</b><small>Enterprise workspace</small></div><ChevronDown size={15}/></button>
   {workspaceOpen&&<div className="workspace-menu"><button onClick={()=>{notify('TekGenie workspace selected');setWorkspaceOpen(false)}}>TekGenie <Check size={14}/></button><button onClick={()=>{notify('Demo workspace switcher');setWorkspaceOpen(false)}}>+ Add workspace</button></div>}
   <div className="nav-caption">WORKSPACE</div>{nav.map(([name,Icon]:any)=><button key={name} className={'nav-link '+(page===name?'active':'')} onClick={()=>go(name)}><Icon size={18}/><span>{name}</span>{name==='Violation review'&&pendingAlerts>0&&<em>{pendingAlerts}</em>}</button>)}
   <div className="nav-caption settings-caption">PREFERENCES</div><button className={'nav-link '+(page==='Settings'?'active':'')} onClick={()=>go('Settings')}><Settings size={18}/><span>Settings</span></button><button className="nav-link" onClick={()=>showModal('help','Help & support')}><CircleHelp size={18}/><span>Help & support</span></button>
   <div className="sidebar-bottom"><div className="profile-avatar">SK</div><div className="profile-copy"><b>Sai Kumar</b><small>{role} account</small></div><button className="icon-btn" onClick={()=>setProfileOpen(v=>!v)}><MoreHorizontal size={19}/></button>{profileOpen&&<div className="profile-menu"><button onClick={()=>showModal('profile','My profile')}>My profile</button><button onClick={signOut}><LogOut size={14}/> Sign out</button></div>}</div>
  </aside>}
  <main className="main">
   {role!=='Candidate'&&(<header className="topbar"><div className="crumb"><span>TekGenie</span><ChevronRight size={14}/><b>{role==='Candidate'?'Candidate portal':page}</b></div><div className="top-actions"><div className="global-search"><Search size={16}/><input placeholder="Search..." value={globalSearch} onChange={e=>setGlobalSearch(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){const q=globalSearch.toLowerCase();go(q.includes("candidate")?"Candidates":q.includes("question")?"Exams":q.includes("exam")?"Exams":"Dashboard")}}}/></div><div className="signed-role"><span>Signed in as</span><b>{role}</b></div><div className="relative"><button className="icon-btn notification" onClick={()=>setNotificationsOpen(v=>!v)}><Bell size={19}/>{pendingAlerts>0&&<i/>}</button>{notificationsOpen&&<div className="popover-menu notification-menu"><b>Notifications</b><p>{pendingAlerts} alerts need review.</p><button onClick={()=>{go('Violation review');setNotificationsOpen(false)}}>Open violation review <ArrowRight size={14}/></button><button onClick={()=>{setAlerts((prev)=>prev.map(a=>({...a,state:'Reviewed'})));setNotificationsOpen(false);notify('All alert notifications marked as reviewed')}}>Mark all as read</button></div>}</div><button className="top-avatar avatar-button" onClick={()=>showModal('profile','My profile')}>SK</button><button className="icon-btn" title="Sign out" aria-label="Sign out" onClick={signOut}><LogOut size={17}/></button></div></header>)}
   {notice&&<div className="toast"><Check size={16}/>{notice}<button onClick={()=>setNotice('')}><X size={14}/></button></div>}
   {role==='Candidate'?<CandidatePortal notify={notify} onProfile={()=>showModal('profile','My profile')} onSignOut={signOut}/>:<>
    <div className="page-heading"><div><div className="eyebrow">GOOD MORNING, SAI</div><h1>{page}</h1><p>{page==='Dashboard'?'Here’s what’s happening with your examinations today.':`Manage and review your ${page.toLowerCase()} workspace.`}</p></div><div className="heading-actions">{role==='Admin'&&(page==='Dashboard'||page==='Exams'||page==='Examinations')&&<button className="btn primary" onClick={()=>showModal('exam','Create examination')}><Plus size={17}/> Create examination</button>}</div></div>
    {page==='Dashboard'&&<Overview role={role} exams={exams} alerts={alerts} dashboard={dashboardData} setPage={go} notify={notify}/>}
    {page==='Question Bank'&&<section className="card exam-centric-question-hub">
      <div className="card-heading"><div><h3>Question creation workspace</h3><p>Questions are created within an examination. There is no pre-populated reusable question repository.</p></div><button className="btn primary" onClick={()=>showModal('exam','Create examination')}><Plus size={16}/> Create examination</button></div>
      <div className="modal-note"><BookOpen size={17}/> Select a draft examination to add questions manually or import an Excel/CSV file. Questions are saved against that examination.</div>
      <h3 className="question-hub-subtitle">Draft examinations</h3>
      {exams.filter((exam:any)=>exam.status==='Draft').length===0?<div className="empty">No draft examinations yet. Create an examination to start adding questions.</div>:<div className="question-hub-list">{exams.filter((exam:any)=>exam.status==='Draft').map((exam:any)=><div className="question-hub-row" key={exam.id}><div className="question-hub-copy"><b>{exam.title}</b><small>{exam.code} · {exam.duration} minutes · {exam.date}</small></div><span className="status-pill">Draft</span><button className="btn secondary" onClick={()=>showModal('examBuilder','Add questions to examination',{examId:String(exam.id),examTitle:exam.title,code:exam.code})}>Add questions <ArrowRight size={15}/></button></div>)}</div>}
      <div className="question-hub-footnote">For bulk question entry, open a draft examination and choose Import file. Supported formats: .xlsx and .csv.</div>
    </section>}
    {(page==='Exams'||page==='Examinations'||page==='My examinations')&&<Examinations exams={filteredExams} search={search} setSearch={setSearch} filter={filter} setFilter={setFilter} openCreate={()=>showModal('exam','Create examination')} notify={notify} openDetails={(e:Exam)=>showModal('examDetails',e.title,e)}/>}
    {page==='Candidates'&&<Candidates rows={filteredCandidates} search={search} setSearch={setSearch} filter={filter} setFilter={setFilter} invite={openCandidateInvite} addCandidate={()=>showModal('candidate','Add candidate')} notify={notify} onDeactivate={deactivateCandidate} onImportCsv={importCandidatesCsv} onInvite={sendCandidateInvite} onEdit={(c:Candidate)=>showModal('editCandidate','Edit candidate',c)} onAssign={async(c:Candidate)=>{try{const history=await candidateApi.assignmentHistory(c.userId||'');showModal('assignExams','Assign examinations',{...c,assignments:history.items||[]});}catch(error){showModal('assignExams','Assign examinations',{...c,assignments:[]});notify(error instanceof Error?error.message:'Unable to load existing assignments');}void loadCandidateExams();}} onHistory={async(c:Candidate)=>{try{const h=await candidateApi.assignmentHistory(c.userId||'');showModal('assignmentHistory','Examination assignment history',{candidate:c,...h});}catch(error){notify(error instanceof Error?error.message:'Unable to load assignment history');}}} onReset={(c:Candidate)=>showModal('resetCandidate','Reset candidate password',c)} onToggle={toggleCandidate} onDelete={permanentlyDeleteCandidate} onExport={()=>downloadCsv('tekgenie-candidates.csv',[['Candidate','User ID','Email','Department','Assigned exam','Status'],...filteredCandidates.map(c=>[c.name,c.id,c.email,c.department||'',c.assignedExam||'',c.status])])}/>}

    {(page==='Live Monitoring'||page==='Live monitoring')&&<Monitoring sessions={monitorSessions} loading={monitorLoading} notify={notify}/>}
    {page==='Violation review'&&<Violations alerts={alerts} review={(a:AlertItem)=>showModal('violation','Review proctoring alert',a)}/>}
    {(page==='Reports'||page==='Reports & analytics')&&<Reports data={reportData} results={reportResults} loading={reportLoading} download={(rows:string[][])=>downloadCsv('tekgenie-examination-report.csv',rows)}/>}
    {page==='Results'&&<ResultsPage results={adminResults} loading={resultsLoading} notify={notify} download={downloadCsv} openResult={(r:any)=>showModal('resultDetails','Examination result',{name:r.candidate_name,id:r.candidate_code||r.candidate_user_id,email:r.email,status:'Completed',score:`${Number(r.percentage).toFixed(2)}%`,assignedExam:r.exam_title,activity:r.submitted_at?new Date(r.submitted_at).toLocaleString():'—',resultReviewed:r.publication_status==='published',resultId:r.result_id,scoredMarks:r.score,totalMarks:r.total_marks,outcome:r.outcome,submittedAt:r.submitted_at})} onPublish={async(id:string)=>{try{await resultsApi.publish(id);const rows=await resultsApi.list();setAdminResults(rows);notify('Result published successfully');}catch(error){notify(error instanceof Error?error.message:'Unable to publish result');}}} />}
    {page==='Feedback'&&<FeedbackPage items={feedbackItems} loading={feedbackLoading} onStatusChange={async (id:string,status:'open'|'reviewed')=>{try{await feedbackApi.updateStatus(id,status);const rows=await feedbackApi.list();setFeedbackItems(rows);notify('Feedback review status saved to PostgreSQL');}catch(error){notify(error instanceof Error?error.message:'Unable to update feedback status');}}}/>}
    {page==='Audit Logs'&&<AuditLogs logs={auditItems} loading={auditLoading} download={(rows:string[][])=>downloadCsv('tekgenie-audit-logs.csv',rows)}/>}
    {page==='Settings'&&<SettingsPage settings={settings} setSettings={setSettings} notify={notify}/>}
   </>}
  </main>
  {modal&&createPortal(<Modal state={modal} close={()=>setModal(null)} onChangeOwnPassword={changeOwnPassword} exams={exams} candidateExams={candidateExams} candidateDepartments={candidateDepartments} onCreateExam={createExam} onFinishExamBuilder={()=>{setModal(null);go('Examinations')}} onAddExamQuestion={addExamQuestion} onImportExamQuestionFile={importExamQuestionFile} onAddCandidate={addCandidate} onEditCandidate={saveCandidateEdit} onAssignCandidateExams={assignCandidateExams} onResetCandidatePassword={resetCandidatePassword} onExportResult={(c:Candidate)=>downloadCsv(`result-${c.id}.csv`,[['Candidate','Candidate ID','Email','Status','Score','Assigned exam'],[c.name,c.id,c.email,c.status,c.score,c.assignedExam||'—']])} onReviewResult={(id:string)=>{setCandidates(prev=>prev.map(c=>c.id===id?{...c,resultReviewed:true}:c));setModal(null);notify('Candidate result marked as reviewed')}} onAddQuestion={addQuestionSet} onSaveBankQuestion={saveBankQuestion} onDeleteBankQuestion={deleteBankQuestion} onDeleteQuestionSet={deleteQuestionSet} onUpdateQuestionSet={updateQuestionSet} openModal={showModal} onAlert={updateAlert} onPublish={async (id:string|number)=>{try{const validation:any=await examApi.validate(String(id));if(!validation.valid){notify(`Cannot publish: ${validation.errors?.join('; ')||'Examination validation failed'}`);return;}await examApi.publish(String(id));const rows=await examApi.list();setExams((rows as any[]).map(row=>mapBackendExam(row as BackendExam)));notify(`Examination published. ${validation.question_count} questions · ${validation.total_marks} marks`);}catch(error){notify(error instanceof Error?error.message:'Unable to publish examination');}}} onManageCandidates={()=>{go('Candidates');setModal(null)}} notify={notify}/>,document.body)}
 </div>;
}

function Overview({role,exams,alerts,dashboard,setPage,notify}:any){
 const data=dashboard?.results_per_day||[];
 const averages=dashboard?.average_score_by_exam||[];
 const metrics=[
  ['Total Candidates',String(dashboard?.total_candidates??0),'Registered',Users],
  ['Active Exams',String(dashboard?.active_exams??0),'Published examinations',FileText],
  ['Completed Exams',String(dashboard?.completed_exams??0),'All time',CheckCircle2],
  ['Average Score',`${Number(dashboard?.average_score??0).toFixed(1)}%`,'Across all results',TrendingUp],
  ['Highest Score',`${Number(dashboard?.highest_score??0).toFixed(1)}%`,dashboard?.highest_scorer||'No results yet',Award],
  ['Lowest Score',`${Number(dashboard?.lowest_score??0).toFixed(1)}%`,'All time',AlertTriangle],
  ["Today's Exams",String(dashboard?.todays_exams??0),'Scheduled today',Timer],
  ['Online Candidates',String(dashboard?.online_candidates??0),'Active proctor sessions',Activity],
  ['Warnings (24h)',String(dashboard?.warnings_24h??0),'Medium/high severity',Shield],
  ['Cheating Flags',String(dashboard?.cheating_flags??0),'Sessions with 3+ events',ShieldAlert]
 ];
 return <div className="reference-dashboard">
  {!dashboard&&<div className="empty">Loading dashboard data from database…</div>}
  <div className="reference-metrics">{metrics.map(([label,value,sub,Icon]:any)=><button className="reference-metric" key={label} onClick={()=>setPage(label.includes('Candidate')||label.includes('Online')?'Candidates':label.includes('Exam')||label.includes("Today's")?'Exams':label.includes('Score')?'Results':'Live Monitoring')}><div><span>{label}</span><Icon size={17}/></div><strong className={label==='Highest Score'?'green-text':label==='Lowest Score'||label==='Cheating Flags'?'red-text':''}>{value}</strong><small>{sub}</small></button>)}</div>
  <div className="reference-charts">
   <section className="card chart-card"><h3>Results per day · pass count</h3><div className="chart-area">{data.length===0?<div className="empty">No examination results yet.</div>:<ResponsiveContainer width="100%" height="100%"><LineChart data={data} margin={{top:18,right:14,left:0,bottom:4}}><CartesianGrid strokeDasharray="3 4" stroke="#E5E9F0"/><XAxis dataKey="day" tick={{fontSize:10,fill:'#6B7788'}}/><YAxis tick={{fontSize:10,fill:'#6B7788'}}/><Tooltip/><Line type="monotone" dataKey="total" name="Total results" stroke="#0F5BD8" strokeWidth={2.2} dot={false}/><Line type="monotone" dataKey="passed" name="Passed" stroke="#0E7C86" strokeWidth={2.2} dot={false}/></LineChart></ResponsiveContainer>}</div></section>
   <section className="card chart-card"><h3>Avg score by exam</h3><div className="chart-area">{averages.length===0?<div className="empty">No examination scores yet.</div>:<ResponsiveContainer width="100%" height="100%"><BarChart data={averages} margin={{top:18,right:5,left:-18,bottom:4}}><CartesianGrid strokeDasharray="3 4" stroke="#E5E9F0"/><XAxis dataKey="exam" tick={{fontSize:9,fill:'#6B7788'}}/><YAxis domain={[0,100]} tick={{fontSize:10,fill:'#6B7788'}}/><Tooltip/><Bar dataKey="score" fill="#0F5BD8" radius={[7,7,0,0]}/></BarChart></ResponsiveContainer>}</div></section>
  </div>
  <section className="card dashboard-lower"><div className="card-heading"><div><h3>Recent examination activity</h3><p>Latest examinations from your workspace</p></div><button className="text-btn" onClick={()=>setPage('Exams')}>View exams <ArrowRight size={15}/></button></div><div className="table-wrap"><table><thead><tr><th>EXAMINATION</th><th>DATE & TIME</th><th>CANDIDATES</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>{exams.slice(0,4).map((e:Exam)=><tr key={e.id}><td><b>{e.title}</b><small>{e.code}</small></td><td>{e.date}<small>{e.time}</small></td><td>{e.candidates}</td><td><Badge tone={e.status==='Published'?'green':e.status==='Completed'?'blue':'gray'}>{e.status}</Badge></td><td><button type="button" className="icon-btn exam-details-trigger" title={`View ${e.title} details`} aria-label={`View ${e.title} details`} onClick={(event)=>{event.preventDefault();event.stopPropagation();showModal('examDetails',e.title,e);}}><Eye size={16}/></button></td></tr>)}</tbody></table>{exams.length===0&&<div className="empty">No examinations found.</div>}</div></section>
 </div>;
}
function ActivityItem({icon:Icon,tone,title,desc,time}:any){return <div className="activity-item"><div className={'activity-icon '+tone}><Icon size={16}/></div><div className="activity-copy"><b>{title}</b><span>{desc}</span></div><time>{time}</time></div>}
function Examinations({exams,search,setSearch,filter,setFilter,openCreate,notify,openDetails}:any){return <section className="card"><div className="toolbar"><div className="search-box"><Search size={17}/><input placeholder="Search examinations..." value={search} onChange={e=>setSearch(e.target.value)}/></div><select className="filter-select" value={filter} onChange={e=>setFilter(e.target.value)}><option>All</option><option>Published</option><option>Draft</option><option>Completed</option></select><button className="btn secondary" onClick={()=>{setFilter('All');setSearch('');notify('Filters cleared')}}><Filter size={16}/> Clear filters</button><button className="btn primary" onClick={openCreate}><Plus size={16}/> New examination</button></div><div className="table-wrap"><table><thead><tr><th>EXAMINATION</th><th>DATE & TIME</th><th>DURATION</th><th>CANDIDATES</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{exams.map((e:Exam)=><tr key={e.id}><td><b>{e.title}</b><small>{e.code}</small></td><td>{e.date}<small>{e.time}</small></td><td>{e.duration} min</td><td>{e.candidates}</td><td><Badge tone={e.status==='Published'?'green':e.status==='Completed'?'blue':'gray'}>{e.status}</Badge></td><td><button className="icon-btn" onClick={()=>openDetails(e)}><MoreHorizontal/></button></td></tr>)}</tbody></table>{exams.length===0&&<div className="empty">No examinations match your search or filter.</div>}</div><div className="table-footer">Showing {exams.length} examinations <span>Page 1 of 1 <ChevronLeft size={15}/><ChevronRight size={15}/></span></div></section>}
function Candidates({rows,search,setSearch,filter,setFilter,invite,addCandidate,notify,onDeactivate,onImportCsv,onInvite,onEdit,onAssign,onHistory,onReset,onToggle,onDelete,onExport}:any){
 const [openMenu,setOpenMenu]=useState<string|null>(null);
 return <section className="card">
  <div className="toolbar">
   <div className="search-box"><Search size={17}/><input placeholder="Search candidates..." value={search} onChange={e=>setSearch(e.target.value)}/></div>
   <select className="filter-select" value={filter} onChange={e=>setFilter(e.target.value)}><option>All</option><option>Active</option><option>Invited</option><option>Suspended</option></select>
   <button className="btn secondary" onClick={()=>{setSearch('');setFilter('All')}}><Filter size={16}/> Clear</button>
   <label className="btn secondary"><ExternalLink size={15}/> Import CSV<input type="file" accept=".csv,text/csv" style={{display:'none'}} onChange={(e:any)=>{const file=e.target.files?.[0];if(file)onImportCsv(file);e.target.value=''}}/></label>
   <button className="btn secondary" onClick={onExport}><Download size={15}/> Export</button>
   <button className="btn primary" onClick={addCandidate||invite}><Plus size={16}/> Add candidate</button>
  </div>
  <div className="table-wrap"><table><thead><tr><th>CANDIDATE</th><th>USER ID</th><th>DEPARTMENT</th><th>ASSIGNED TESTS</th><th>STATUS</th><th>ACTIONS</th></tr></thead>
   <tbody>{rows.map((c:Candidate)=><tr key={c.userId||c.id}>
    <td><div className="candidate-cell"><div className="candidate-avatar">{c.name.split(' ').map(x=>x[0]).join('').slice(0,3)}</div><div><b>{c.name}</b><small>{c.email}</small></div></div></td>
    <td>{c.id}</td><td>{c.department||'—'}</td><td><button className="text-btn" onClick={()=>onHistory(c)}>{c.assignedExamCount||0} test{c.assignedExamCount===1?'':'s'}</button><small>{c.assignedExam||'No examinations assigned'}</small></td>
    <td><Badge tone={c.status==='Active'?'green':c.status==='Suspended'?'red':'gray'}>{c.status}</Badge></td>
    <td><div className="relative candidate-actions"><button className="icon-btn" title="Candidate actions" aria-label={`Actions for ${c.name}`} onClick={()=>setOpenMenu(openMenu===c.userId?null:(c.userId||c.id))}><MoreHorizontal size={19}/></button>
      {openMenu===(c.userId||c.id)&&<div className="popover-menu candidate-action-menu">
       <button onClick={()=>{setOpenMenu(null);onAssign(c)}}><BookOpen size={15}/> Assign examinations</button>
       <button onClick={()=>{setOpenMenu(null);onEdit(c)}}><FileText size={15}/> Edit</button>
       <button onClick={()=>{setOpenMenu(null);onReset(c)}}><LockKeyhole size={15}/> Reset password</button>
       <button onClick={()=>{setOpenMenu(null);onToggle(c)}}><Shield size={15}/> {c.isActive?'Disable':'Enable'}</button>
       <div className="menu-divider"/>
       <button className="danger-text" onClick={()=>{setOpenMenu(null);onDelete(c)}}><XCircle size={15}/> Delete</button>
      </div>}
    </div></td>
   </tr>)}</tbody></table>{rows.length===0&&<div className="empty">No candidates found.</div>}</div>
  <div className="table-footer">Showing {rows.length} candidates</div>
 </section>
}
function Directory({title,subtitle,rows,columns,action,onAdd,onView,notify}:any){
 if(title==='Question bank'){const [qSearch,setQSearch]=useState('');const questionRows=rows.flatMap((set:any)=>((set.questions||[]).map((q:BankQuestion)=>({set,q})))).filter(({set,q}:any)=>(q.text+' '+set.title+' '+set.category).toLowerCase().includes(qSearch.toLowerCase()));return <section className="card"><div className="question-bank-toolbar"><div className="search-box"><Search size={16}/><input placeholder="Search questions, subjects..." value={qSearch} onChange={e=>setQSearch(e.target.value)}/></div><button className="btn primary" onClick={onAdd}><Plus size={16}/> Add question</button></div><div className="question-card-grid">{questionRows.map(({set,q}:any)=> <article className="question-card-tile" key={q.id}><div className="question-tile-head"><span>{String(q.id).slice(-8)}</span><span>{set.title}</span><button className="icon-btn" onClick={()=>onView(set)}><MoreHorizontal size={17}/></button></div><h3>{q.text}</h3><div className="question-tile-options">{q.options.map((o:string,j:number)=><div className={j===q.correct?'correct':''} key={j}>{String.fromCharCode(65+j)}. {o}</div>)}</div><div className="question-tile-foot"><Badge tone={q.difficulty==='Easy'?'green':q.difficulty==='Medium'?'orange':'red'}>{q.difficulty}</Badge><Badge>{q.marks} mark{q.marks===1?'':'s'}</Badge><span>{set.title}</span><button className="icon-btn" title="Manage question set" onClick={()=>onView(set)}><Eye size={15}/></button></div></article>)}</div>{questionRows.length===0&&<div className="empty">No questions match your search. Add a question to get started.</div>}</section>}
 return <section className="card"><div className="card-heading"><div><h3>{title}</h3><p>{subtitle}</p></div><button className="btn primary" onClick={onAdd}><Plus size={16}/>{action}</button></div><div className="table-wrap"><table><thead><tr>{columns.map((c:string)=><th key={c}>{c.toUpperCase()}</th>)}<th>ACTIONS</th></tr></thead><tbody>{rows.map((r:any,i:number)=><tr key={r.id||i}>{Object.values(r).map((v:any,j:number)=><td key={j}>{String(v)}</td>)}<td><button className="icon-btn" onClick={()=>onView?onView(r):notify('Details opened')}><Eye size={16}/></button></td></tr>)}</tbody></table></div></section>
}
function Monitoring({sessions,loading,notify}:any){
 const [eventsBySession,setEventsBySession]=useState<Record<string,any[]>>({});
 const [expanded,setExpanded]=useState<string|null>(null);
 const active=sessions.filter((s:any)=>String(s.status).toLowerCase()==='active');
 const flagged=sessions.filter((s:any)=>Boolean(s.flagged));
 async function toggleEvents(id:string){
  if(expanded===id){setExpanded(null);return;}
  setExpanded(id);
  if(eventsBySession[id])return;
  try{const rows=await proctorApi.events(id);setEventsBySession(prev=>({...prev,[id]:rows}));}
  catch(error){notify(error instanceof Error?error.message:'Unable to load session events');setExpanded(null);}
 }
 return <>
  <div className="monitor-summary">
   <div className="monitor-stat"><span className="live-dot"/>ACTIVE SESSIONS<strong>{active.length}</strong></div>
   <div className="monitor-stat">TOTAL SESSIONS<strong>{sessions.length}</strong></div>
   <div className="monitor-stat">FLAGGED SESSIONS<strong className="red-text">{flagged.length}</strong></div>
   <div className="monitor-stat">PROCTOR EVENTS<strong>{sessions.reduce((n:number,s:any)=>n+Number(s.event_count||0),0)}</strong></div>
  </div>
  <section className="card">
   <div className="card-heading"><div><h3>Live candidate monitoring</h3><p>Session and proctor-event data retrieved from PostgreSQL. Candidate video requires a separately configured WebRTC service.</p></div><Badge tone="blue">Database connected</Badge></div>
   {loading?<div className="empty">Loading proctor sessions from database...</div>:sessions.length===0?<div className="empty">No proctor sessions have been recorded yet.</div>:<div className="table-wrap"><table><thead><tr><th>CANDIDATE</th><th>EXAMINATION</th><th>SESSION STATUS</th><th>STARTED</th><th>EVENTS</th><th>RISK</th><th>ACTION</th></tr></thead><tbody>{sessions.map((s:any)=><tr key={s.id}><td><b>{s.candidate_name||'Unknown candidate'}</b><small>{s.candidate_email||s.candidate_user_id}</small></td><td><b>{s.exam_title||'Unknown exam'}</b><small>{s.exam_code||''}</small></td><td><Badge tone={String(s.status).toLowerCase()==='active'?'green':'gray'}>{s.status}</Badge></td><td>{s.started_at?new Date(s.started_at).toLocaleString():'—'}</td><td>{Number(s.event_count||0)}</td><td><Badge tone={s.flagged?'red':'green'}>{s.flagged?`${s.high_severity_events} high severity`:'No high severity events'}</Badge></td><td><button className="btn secondary compact" onClick={()=>toggleEvents(s.id)}>{expanded===s.id?'Hide events':'View events'}</button></td></tr>)}</tbody></table></div>}
   {expanded&&<div className="detail-list"><h3>Session events</h3>{(eventsBySession[expanded]||[]).length===0?<p className="muted">No events recorded for this session.</p>:(eventsBySession[expanded]||[]).map((event:any)=><div key={event.id}><span>{event.event_type} · {event.severity}</span><b>{new Date(event.occurred_at).toLocaleString()}</b><small>{JSON.stringify(event.details||{})}</small></div>)}</div>}
  </section>
 </>;
}
function Violations({alerts,review}:any){return <section className="card"><div className="card-heading"><div><h3>Violation review queue</h3><p>Review AI-generated signals and record administrator decisions.</p></div><Badge tone="red">{alerts.filter((a:AlertItem)=>a.state==='Pending').length} pending</Badge></div><div className="table-wrap"><table><thead><tr><th>ACTIVITY</th><th>CANDIDATE / EXAM</th><th>SEVERITY</th><th>TIME</th><th>STATUS</th><th>REVIEW</th></tr></thead><tbody>{alerts.map((a:AlertItem)=><tr key={a.id}><td><b>{a.title}</b></td><td>{a.subject}</td><td><Badge tone={a.severity==='High'?'red':a.severity==='Medium'?'orange':'gray'}>{a.severity}</Badge></td><td>{a.time}</td><td><Badge tone={a.state==='Reviewed'?'green':a.state==='Dismissed'?'gray':'orange'}>{a.state}</Badge></td><td><button className="btn secondary compact" onClick={()=>review(a)}>{a.state==='Pending'?'Review':'View'}</button></td></tr>)}</tbody></table></div></section>}
function Reports({data,results,loading,download}:any){
 const total=Number(data?.total_candidates||0),completed=Number(data?.completed_attempts||0),inProgress=Number(data?.in_progress||0),notStarted=Number(data?.not_started||0);
 const denominator=Math.max(total,1);
 const bars=[['Completed',Math.round((completed/denominator)*100)],['In progress',Math.round((inProgress/denominator)*100)],['Not started',Math.round((notStarted/denominator)*100)]];
 const exportRows=[['Candidate','Email','Examination','Score','Total marks','Percentage','Outcome'],...results.map((r:any)=>[r.candidate_name,r.email,r.exam_title,r.score,r.total_marks,r.percentage,r.outcome])];
 return <div className="report-grid">
  <div className="card report-card"><div className="report-heading"><div><div className="eyebrow">EXAMINATION PERFORMANCE</div><h3>Assessment summary</h3></div><button className="btn secondary" disabled={loading} onClick={()=>download(exportRows)}><Download size={15}/> Export CSV</button></div>
   {loading?<div className="empty">Loading report data from database...</div>:!data?<div className="empty">Report data is unavailable.</div>:<><div className="big-number">{total.toLocaleString()} <small>registered candidates</small></div><div className="report-kpis"><span>Examinations: <b>{Number(data.total_exams||0)}</b></span><span>Completed attempts: <b>{completed}</b></span><span>Average score: <b>{Number(data.average_percentage||0).toFixed(1)}%</b></span><span>Pass / Fail: <b>{Number(data.passed||0)} / {Number(data.failed||0)}</b></span></div><div className="bar-chart">{bars.map(([name,value]:any)=><div className="bar-row" key={name}><span>{name}</span><div className="bar-bg"><i style={{width:Math.min(100,Math.max(0,value))+'%'}}/></div><b>{value}%</b></div>)}</div></>}
  </div>
  <div className="card report-card"><div className="eyebrow">PROCTORING INSIGHTS</div><h3>Session integrity overview</h3>{loading?<div className="empty">Loading proctoring metrics...</div>:<><div className="big-number">{Number(data?.integrity_percentage||0).toFixed(1)}% <small>clean sessions</small></div><div className="integrity-ring"><div><b>{Number(data?.integrity_percentage||0).toFixed(1)}%</b><span>Unflagged</span></div></div><p className="muted">{Number(data?.clean_sessions||0)} clean sessions · {Number(data?.flagged_sessions||0)} flagged sessions · {Number(data?.total_sessions||0)} total sessions</p></>}<p className="muted">Proctoring signals are indicators for review, not automatic proof of misconduct.</p></div>
  <div className="card report-card report-card--wide"><div className="eyebrow">EXAMINATION BREAKDOWN</div><h3>Results by examination</h3>{loading?<div className="empty">Loading examination breakdown...</div>:!data?.results_by_exam?.length?<div className="empty">No examination result records are available yet.</div>:<div className="table-wrap"><table><thead><tr><th>EXAMINATION</th><th>ATTEMPTS</th><th>AVERAGE SCORE</th></tr></thead><tbody>{data.results_by_exam.map((row:any)=><tr key={row.exam}><td><b>{row.exam}</b></td><td>{row.attempts}</td><td>{Number(row.average_percentage||0).toFixed(1)}%</td></tr>)}</tbody></table></div>}</div>
 </div>;
}
function SettingsPage({settings,setSettings,notify}:any){const change=(key:string,value:any)=>setSettings((s:any)=>({...s,[key]:value}));return <div className="settings-grid"><section className="card"><h3>Organization profile</h3><p className="muted">Manage workspace identity and default preferences.</p><label>Organization name</label><input value={settings.organization} onChange={e=>change('organization',e.target.value)}/><label>Support email</label><input type="email" value={settings.email} onChange={e=>change('email',e.target.value)}/><button className="btn primary" onClick={()=>notify('Organization settings saved locally')}><Save size={15}/> Save changes</button></section><section className="card"><h3>Proctoring defaults</h3><p className="muted">Default rules applied to new examinations.</p>{[['webcam','Require webcam'],['microphone','Require microphone'],['fullscreen','Fullscreen mode'],['tab','Detect tab switching'],['evidence','Capture evidence snapshots']].map(([key,label]:any)=><label className="toggle-row" key={key}>{label}<input type="checkbox" checked={!!settings[key]} onChange={e=>change(key,e.target.checked)}/></label>)}</section></div>}

function LoginScreen({email,setEmail,password,setPassword,showPassword,setShowPassword,error,onSubmit}:any){
 return <div className="login-page">
  <div className="login-shell">
   <div className="login-brand"><div className="login-mark"><ShieldCheck size={25}/></div><div><b>TekGenie</b><span>PROCTOR</span></div></div>
   <div className="login-card">
    <div className="login-kicker">SECURE EXAMINATION PLATFORM</div>
    <h1>Welcome back</h1><p className="login-subtitle">Sign in to continue to your workspace.</p>
    <form onSubmit={onSubmit} className="login-form">
     <label htmlFor="login-email">Work email</label><input id="login-email" type="email" autoComplete="username" placeholder="name@company.com" value={email} onChange={e=>setEmail(e.target.value)} required/>
     <div className="login-password-label"><label htmlFor="login-password">Password</label><button type="button" onClick={()=>setShowPassword((v:boolean)=>!v)}>{showPassword?'Hide':'Show'}</button></div>
     <input id="login-password" type={showPassword?'text':'password'} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={e=>setPassword(e.target.value)} required/>
     {error&&<div className="login-error"><AlertTriangle size={15}/>{error}</div>}
     <button className="btn primary login-submit" type="submit">Sign in <ArrowRight size={17}/></button>
    </form>
    <div className="login-security"><LockKeyhole size={15}/> Protected access for authorized users</div>
   </div>
   <div className="login-footer">© 2026 TekGenie · All rights reserved</div>
  </div>
 </div>
}

function ResultsPage({results,loading,notify,download,openResult,onPublish}:any){
 const [query,setQuery]=useState(''); const [publication,setPublication]=useState('All');
 const rows=results.filter((r:any)=>(`${r.candidate_name||''} ${r.candidate_code||''} ${r.email||''} ${r.exam_title||''}`).toLowerCase().includes(query.toLowerCase())&&(publication==='All'||(publication==='Published'?r.publication_status==='published':r.publication_status!=='published')));
 const exportRows=[['Candidate','Candidate ID','Email','Examination','Score','Total marks','Percentage','Outcome','Submitted at','Publication'],...rows.map((r:any)=>[r.candidate_name,r.candidate_code||r.candidate_user_id,r.email,r.exam_title,r.score,r.total_marks,r.percentage,r.outcome,r.submitted_at||'',r.publication_status])];
 return <section className="card"><div className="card-heading"><div><h3>Examination results</h3><p>Only submitted examinations with saved result records are displayed.</p></div><button className="btn secondary" disabled={loading||rows.length===0} onClick={()=>download('tekgenie-results.csv',exportRows)}><Download size={15}/> Export results</button></div>
 <div className="toolbar results-toolbar"><div className="search-box"><Search size={16}/><input placeholder="Search candidate, ID or examination..." value={query} onChange={e=>setQuery(e.target.value)}/></div><select className="filter-select" value={publication} onChange={e=>setPublication(e.target.value)}><option>All</option><option>Published</option><option>Pending</option></select><button className="btn secondary" onClick={()=>{setQuery('');setPublication('All');notify('Result filters cleared')}}><Filter size={15}/> Clear filters</button></div>
 {loading?<div className="empty">Loading examination results from PostgreSQL...</div>:<div className="table-wrap"><table><thead><tr><th>CANDIDATE</th><th>ID</th><th>EXAMINATION</th><th>SCORE</th><th>RESULT</th><th>PUBLICATION</th><th>ACTION</th></tr></thead><tbody>{rows.map((r:any)=><tr key={r.result_id}><td><b>{r.candidate_name}</b><small>{r.email}</small></td><td>{r.candidate_code||'—'}</td><td>{r.exam_title}</td><td>{Number(r.percentage).toFixed(2)}%</td><td><Badge tone={String(r.outcome).toLowerCase()==='pass'?'green':'red'}>{String(r.outcome).toUpperCase()}</Badge></td><td><Badge tone={r.publication_status==='published'?'green':'orange'}>{r.publication_status==='published'?'Published':'Pending release'}</Badge></td><td><button className="text-btn" onClick={()=>openResult(r)}>View result <ArrowRight size={14}/></button>{r.publication_status!=='published'&&<button className="btn secondary compact" onClick={()=>onPublish(r.result_id)}>Publish</button>}</td></tr>)}</tbody></table>{rows.length===0&&<div className="empty">{results.length===0?'No submitted examination results are available yet.':'No results match your search or publication filter.'}</div>}</div>}<div className="table-footer">Showing {rows.length} completed result records <span>Only finalized attempts are included</span></div></section>
}

function FeedbackPage({items,loading,onStatusChange}:any){
 const openCount=items.filter((item:any)=>item.status==='open').length;
 return <section className="card"><div className="card-heading"><div><h3>Candidate feedback</h3><p>Feedback records retrieved from PostgreSQL.</p></div><Badge tone="blue">{openCount} open</Badge></div>
  {loading?<div className="empty">Loading candidate feedback...</div>:items.length===0?<div className="empty">No candidate feedback has been submitted yet.</div>:<div className="table-wrap"><table><thead><tr><th>CANDIDATE</th><th>EXAMINATION</th><th>TOPIC</th><th>RATING</th><th>COMMENT</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>{items.map((f:any)=><tr key={f.id}><td><b>{f.candidate_name||'Former candidate'}</b><small>{f.candidate_email||'—'}</small></td><td>{f.exam_title||'—'}</td><td>{f.topic}</td><td>{'★'.repeat(Number(f.rating||0))}{'☆'.repeat(5-Number(f.rating||0))}</td><td>{f.message}</td><td><Badge tone={f.status==='reviewed'?'green':'orange'}>{f.status}</Badge></td><td><button className="btn secondary compact" onClick={()=>onStatusChange(f.id,f.status==='open'?'reviewed':'open')}>{f.status==='open'?'Mark reviewed':'Reopen'}</button></td></tr>)}</tbody></table></div>}
 </section>;
}
function AuditLogs({logs,loading,download}:any){
 const rows=[['Event','Actor','Module','Resource ID','IP address','Time'],...logs.map((log:any)=>[log.action,log.actor_name||'System',log.resource_type,log.resource_id||'',log.ip_address||'',log.created_at?new Date(log.created_at).toLocaleString():''])];
 return <section className="card"><div className="card-heading"><div><h3>Audit trail</h3><p>Chronological audit records retrieved from PostgreSQL.</p></div><button className="btn secondary" disabled={loading||logs.length===0} onClick={()=>download(rows)}><Download size={15}/> Export logs</button></div>
  {loading?<div className="empty">Loading audit logs...</div>:logs.length===0?<div className="empty">No audit records have been recorded yet.</div>:<div className="table-wrap"><table><thead><tr><th>EVENT</th><th>ACTOR</th><th>MODULE</th><th>RESOURCE ID</th><th>IP ADDRESS</th><th>TIME</th></tr></thead><tbody>{logs.map((log:any)=><tr key={log.id}><td><b>{log.action}</b><small>{JSON.stringify(log.details||{})}</small></td><td>{log.actor_name||'System'}<small>{log.actor_email||''}</small></td><td>{log.resource_type}</td><td>{log.resource_id||'—'}</td><td>{log.ip_address||'—'}</td><td>{log.created_at?new Date(log.created_at).toLocaleString():'—'}</td></tr>)}</tbody></table></div>}
 </section>;
}
function Modal({state,close,onChangeOwnPassword,exams=[],candidateExams=[],candidateDepartments=[],onExportResult,onReviewResult,onCreateExam,onFinishExamBuilder,onAddExamQuestion,onImportExamQuestionFile,onAddCandidate,onEditCandidate,onAssignCandidateExams,onResetCandidatePassword,onAddQuestion,onSaveBankQuestion,onDeleteBankQuestion,onDeleteQuestionSet,onUpdateQuestionSet,openModal,onAlert,onPublish,onManageCandidates,notify}:any){const [helpTopic,setHelpTopic]=useState('Getting started');const [examSearch,setExamSearch]=useState('');const [builderTab,setBuilderTab]=useState<'manual'|'import'>('manual');const [builderFile,setBuilderFile]=useState<File|null>(null);const [builderPreview,setBuilderPreview]=useState<any>(null);const [builderCount,setBuilderCount]=useState(0);const d=state.data;return <div className="modal-backdrop" onClick={close}><div className={"modal "+(["candidate","editCandidate","resetCandidate","assignExams","assignmentHistory","bankQuestion","resultDetails","examDetails","examBuilder"].includes(state.kind)?"modal--scroll":"")} role="dialog" aria-modal="true" aria-labelledby="tekgenie-modal-title" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><div className="eyebrow">TekGenie PROCTOR</div><h2 id="tekgenie-modal-title">{state.title}</h2></div><button type="button" className="icon-btn" onClick={close}><X/></button></div>
 {state.kind==='exam'&&<form onSubmit={onCreateExam}><label>Examination title</label><input name="title" required placeholder="e.g. Software Engineering Assessment"/><div className="form-grid"><div><label>Duration</label><select name="duration" defaultValue="60"><option value="30">30 minutes</option><option value="45">45 minutes</option><option value="60">60 minutes</option><option value="90">90 minutes</option><option value="120">120 minutes</option></select></div><div><label>Scheduled date</label><input name="date" type="date"/></div></div><label>Start time</label><input name="time" type="time" defaultValue="10:00"/><div className="modal-note"><ShieldCheck size={17}/> The examination will be saved as a draft. You can publish it after adding questions and candidates.</div><div className="modal-actions"><button type="button" className="btn secondary" onClick={close}>Cancel</button><button className="btn primary">Create draft <ArrowRight size={16}/></button></div></form>}
 {state.kind==='examBuilder'&&<div className="exam-builder-flow">
  <div className="modal-note"><BookOpen size={17}/> Draft: <b>{d.examTitle}</b> · {d.code}. Questions are created for this examination and are not maintained in a reusable question repository.</div><div className="exam-builder-count"><span>Questions added in this session</span><strong>{builderCount}</strong></div>
  <div className="exam-builder-tabs"><button type="button" className={builderTab==='manual'?'active':''} onClick={()=>setBuilderTab('manual')}><Plus size={15}/> Create manually</button><button type="button" className={builderTab==='import'?'active':''} onClick={()=>setBuilderTab('import')}><FileText size={15}/> Import file</button></div>
  {builderTab==='manual'&&<form onSubmit={async(event)=>{const added=await onAddExamQuestion(event,d.examId);if(added)setBuilderCount((count:number)=>count+1)}}><div className="field"><label>Question *</label><textarea name="prompt" required minLength={5} rows={3} placeholder="Enter the question"/></div><div className="form-grid"><div className="field"><label>Subject</label><input name="subject" defaultValue="General"/></div><div className="field"><label>Topic</label><input name="topic" placeholder="Optional topic"/></div></div><div className="form-grid"><div className="field"><label>Difficulty</label><select name="difficulty" defaultValue="easy"><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></div><div className="field"><label>Marks</label><input name="marks" type="number" min="0.01" max="100" step="0.25" defaultValue="1" required/></div></div>{['A','B','C','D'].map(letter=><div className="field" key={letter}><label>Option {letter} *</label><input name={`option_${letter}`} required placeholder={`Enter option ${letter}`}/></div>)}<div className="form-grid"><div className="field"><label>Correct answer</label><select name="correct_answer"><option>A</option><option>B</option><option>C</option><option>D</option></select></div><div className="field"><label>Explanation (optional)</label><input name="explanation" placeholder="Explain the answer"/></div></div><div className="modal-actions"><button type="button" className="btn secondary" onClick={close}>Finish later</button><button className="btn primary"><Plus size={15}/> Add question</button></div></form>}
  {builderTab==='import'&&<div className="exam-import-panel"><p className="muted">Upload an Excel (.xlsx) or CSV (.csv) file. Each row becomes a question linked directly to this draft examination.</p><button type="button" className="btn secondary" onClick={()=>{const csv='Question,Subject,Topic,Option A,Option B,Option C,Option D,Correct Answer,Difficulty,Marks,Explanation\n"What does CPU stand for?",Computer Science,Computer Basics,Central Processing Unit,Control Processing Unit,Computer Personal Unit,Central Program Unit,A,Easy,1,"CPU executes program instructions."';const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='tekgenie-exam-question-template.csv';a.click();URL.revokeObjectURL(url)}}><Download size={15}/> Download CSV template</button><div className="modal-note"><Download size={16}/> Required columns: Question, Subject, Topic, Option A, Option B, Option C, Option D, Correct Answer, Difficulty, Marks, Explanation.</div><div className="field"><label>Question file</label><input type="file" accept=".xlsx,.csv" onChange={event=>setBuilderFile(event.target.files?.[0]||null)}/></div><p className="muted">Maximum 10 MB and 2,000 questions per upload. Invalid rows are reported with their spreadsheet row numbers.</p>{builderPreview&&<div className="import-preview-summary"><div className="assign-summary-grid"><div><span>Total rows</span><strong>{builderPreview.total_rows}</strong></div><div><span>Valid</span><strong className="green-text">{builderPreview.valid}</strong></div><div><span>Invalid</span><strong className="red-text">{builderPreview.invalid}</strong></div></div>{(builderPreview.errors||[]).slice(0,8).map((item:any)=><p className="import-row-error" key={item.row}>Row {item.row}: {(item.errors||[]).join('; ')}</p>)}{builderPreview.invalid>8&&<p className="muted">And {builderPreview.invalid-8} more invalid rows.</p>}<button type="button" className="btn primary" disabled={!builderPreview.valid} onClick={async()=>{const imported=await onImportExamQuestionFile(d.examId,builderFile!,true);setBuilderCount((count:number)=>count+Number(imported?.created||0));setBuilderPreview(null);setBuilderFile(null)}}><CheckCircle2 size={15}/> Confirm and add {builderPreview.valid} questions</button></div>}<div className="modal-actions"><button type="button" className="btn secondary" onClick={close}>Finish later</button><button type="button" className="btn primary" disabled={!builderFile} onClick={async()=>{const result=await onImportExamQuestionFile(d.examId,builderFile,false);setBuilderPreview(result||null)}}><Search size={15}/> Preview import</button></div></div>}
  <div className="modal-actions"><button type="button" className="btn secondary" onClick={close}>Close builder</button><button type="button" className="btn primary" onClick={()=>onFinishExamBuilder()}>Finish and review exam <ArrowRight size={15}/></button></div>
 </div>}
 {state.kind==='candidate'&&<form onSubmit={onAddCandidate} className="candidate-invite-form"><div className="form-grid"><div className="field"><label>Full name *</label><input name="name" required autoComplete="name" placeholder="e.g. Sneha Rao"/></div><div className="field"><label>Candidate ID *</label><input name="candidateId" required placeholder="e.g. STU10234"/></div></div><div className="field"><label>Email address *</label><input name="email" type="email" required autoComplete="email" placeholder="candidate@example.com"/></div><div className="form-grid"><div className="field"><label>Mobile number</label><input name="mobile" type="tel" placeholder="+91 9876543210"/></div><div className="field"><label>Department</label><input name="department" placeholder="e.g. CSE"/></div></div><div className="field"><label>Temporary password *</label><input name="password" type="password" minLength={12} required autoComplete="new-password" placeholder="Set temporary password"/></div><div className="field"><label>Assign exam</label><select name="exam" defaultValue=""><option value="">— No exam assigned —</option>{candidateExams.filter((x:any)=>String(x.status).toLowerCase()!=='completed').map((x:any)=><option key={x.id} value={x.id}>{x.title}{x.code?` (${x.code})`:''}</option>)}</select></div><div className="modal-note"><Mail size={17}/> Candidate account is saved to PostgreSQL. Invitation email delivery is not configured yet.</div><div className="modal-actions"><button type="button" className="btn secondary" onClick={close}>Cancel</button><button className="btn primary"><UserPlus size={15}/> Add candidate</button></div></form>}
 {state.kind==='editCandidate'&&<form onSubmit={onEditCandidate} className="candidate-invite-form">
  <div className="field"><label>Full name</label><input name="full_name" required minLength={2} defaultValue={d.name}/></div>
  <div className="field"><label>Email address</label><input name="email" type="email" required defaultValue={d.email}/></div>
  <div className="field"><label>Mobile number</label><input name="mobile" type="tel" defaultValue={d.mobile||''}/></div>
  <div className="field"><label>Department</label><select name="department_id" defaultValue={d.departmentId||''}><option value="">— No department —</option>{candidateDepartments.map((dept:any)=><option key={dept.id} value={dept.id}>{dept.name}</option>)}</select></div>
  <div className="field"><label>Assign exam</label><select name="exam_id" defaultValue={d.assignedExamId||''}><option value="">— No exam assigned —</option>{candidateExams.filter((exam:any)=>String(exam.status).toLowerCase()!=='completed').map((exam:any)=><option key={exam.id} value={exam.id}>{exam.title}{exam.code?` (${exam.code})`:''}</option>)}</select></div>
  <div className="modal-actions"><button type="button" className="btn secondary" onClick={close}>Cancel</button><button className="btn primary">Save changes</button></div>
 </form>}
 {state.kind==='assignExams'&&(()=>{const assigned=d.assignments||[];const activeExams=candidateExams.filter((x:any)=>String(x.status).toLowerCase()==='published');const filteredExams=activeExams.filter((x:any)=>`${x.title||''} ${x.code||''}`.toLowerCase().includes(examSearch.toLowerCase()));const activeAssignments=assigned.filter((a:any)=>!['completed','cancelled','expired'].includes(String(a.status||'').toLowerCase()));return <form onSubmit={onAssignCandidateExams} className="candidate-invite-form assign-exams-form">
  <p className="muted assign-intro">Assign one or more active examinations to <b>{d.name}</b>. Reassigning an examination creates a separate assignment and attempt history.</p>
  <div className="assign-summary-grid"><div><span>Already assigned</span><strong>{assigned.length}</strong></div><div><span>Active assignments</span><strong>{activeAssignments.length}</strong></div><div><span>Available exams</span><strong>{activeExams.length}</strong></div></div>
  <section className="assign-section"><div className="assign-section-heading"><div><h3>Previously assigned exams</h3><p>Examinations already linked to this candidate</p></div><span className="assign-count">{assigned.length}</span></div>
   {assigned.length? <div className="assigned-exam-list">{assigned.slice(0,4).map((a:any)=><div className="assigned-exam-row" key={a.assignment_id}><div className="assigned-exam-icon"><BookOpen size={16}/></div><div className="assigned-exam-info"><b>{a.exam_title||'Examination'}</b><small>{a.exam_code||'—'} · {a.total_attempts||0}/{a.attempt_limit||1} attempts used</small></div><Badge tone={String(a.status).toLowerCase()==='completed'?'green':String(a.status).toLowerCase()==='cancelled'?'red':'blue'}>{a.status||'assigned'}</Badge></div>)}</div>:<div className="assign-empty">No examinations have been assigned to this candidate yet.</div>}
  </section>
  <section className="assign-section active-exams-section"><div className="assign-section-heading"><div><h3>Active examinations</h3><p>Select the published exams you want to assign</p></div><span className="assign-count">{activeExams.length}</span></div>
   <div className="assign-search"><Search size={16}/><input aria-label="Search active examinations" placeholder="Search by examination name or code..." value={examSearch} onChange={e=>setExamSearch(e.target.value)}/>{examSearch&&<button type="button" onClick={()=>setExamSearch('')} aria-label="Clear search"><X size={14}/></button>}</div>
   <div className="active-exam-options">{filteredExams.map((x:any)=><label className="active-exam-option" key={x.id}><input type="checkbox" name="exam_ids" value={x.id}/><span className="active-exam-copy"><b>{x.title}</b><small>{x.code||'No exam code'} · {x.duration_minutes||0} min</small></span><span className="exam-status-pill">Published</span></label>)}{filteredExams.length===0&&<div className="assign-empty">{activeExams.length?'No active examinations match your search.':'No published examinations are available to assign.'}</div>}</div>
  </section>
  <div className="form-grid assign-schedule-grid"><div className="field"><label>Available from</label><input name="available_from" type="datetime-local"/></div><div className="field"><label>Available until</label><input name="available_until" type="datetime-local"/></div></div>
  <div className="field"><label>Attempts allowed per assignment</label><select name="attempt_limit" defaultValue="1"><option value="1">1 attempt</option><option value="2">2 attempts</option><option value="3">3 attempts</option><option value="4">4 attempts</option><option value="5">5 attempts</option></select></div>
  <div className="assign-notifications"><label className="checkbox-row"><input type="checkbox" name="notify_email" defaultChecked/> Send email notification</label><label className="checkbox-row"><input type="checkbox" name="notify_in_app" defaultChecked/> Send in-app notification</label></div>
  <div className="modal-note"><Mail size={16}/> Each new assignment gets its own schedule, attempt limit and history. Email delivery follows the configured EMAIL_MODE.</div>
  <div className="modal-actions"><button type="button" className="btn secondary" onClick={close}>Cancel</button><button className="btn primary">Assign examinations</button></div>
 </form>})()}
 {state.kind==='assignmentHistory'&&<><div className="question-set-summary"><div><span>Total assignments</span><b>{d.total??d.items?.length??0}</b></div><div><span>Completed assignments</span><b>{d.completed_count??0}</b></div><div><span>Upcoming / active</span><b>{d.upcoming_count??0}</b></div></div><div className="table-wrap"><table><thead><tr><th>EXAMINATION</th><th>ASSIGNED</th><th>AVAILABILITY</th><th>ATTEMPTS</th><th>STATUS</th></tr></thead><tbody>{(d.items||[]).map((a:any)=><tr key={a.assignment_id}><td><b>{a.exam_title}</b><small>{a.exam_code}</small></td><td>{a.assigned_at?new Date(a.assigned_at).toLocaleString():'—'}</td><td><small>From: {a.available_from?new Date(a.available_from).toLocaleString():'Immediately'}</small><small>Until: {a.available_until?new Date(a.available_until).toLocaleString():'No deadline'}</small></td><td>{a.total_attempts}/{a.attempt_limit}</td><td><Badge tone={a.status==='assigned'?'green':a.status==='cancelled'?'red':'gray'}>{a.status}</Badge></td></tr>)}</tbody></table>{(d.items||[]).length===0&&<div className="empty">No examination assignments yet.</div>}</div><div className="modal-actions"><button className="btn secondary" onClick={close}>Close</button><button className="btn primary" onClick={()=>{close();openModal('assignExams','Assign examinations',d.candidate);}}>Assign another examination</button></div></>}
 {state.kind==='resetCandidate'&&<form onSubmit={onResetCandidatePassword} className="candidate-invite-form">
  <p className="muted">Set a new temporary password for {d.name}. The password must contain at least 12 characters.</p>
  <div className="field"><label>New password</label><input name="new_password" type="password" minLength={12} required autoComplete="new-password"/></div>
  <div className="field"><label>Confirm new password</label><input name="confirm_password" type="password" minLength={12} required autoComplete="new-password"/></div>
  <div className="modal-actions"><button type="button" className="btn secondary" onClick={close}>Cancel</button><button className="btn primary">Reset password</button></div>
 </form>}

  {state.kind==='question'&&<form onSubmit={onAddQuestion}><label>Question set name</label><input name="title" required placeholder="e.g. Logical reasoning"/><label>Category</label><select name="category"><option>Technical</option><option>Aptitude</option><option>General knowledge</option><option>Language</option></select><label>Number of questions</label><input name="count" type="number" min="0" defaultValue="0"/><label>Description</label><textarea name="description" rows={2} placeholder="What topics does this question set cover?"/><div className="modal-actions"><button type="button" className="btn secondary" onClick={close}>Cancel</button><button className="btn primary">Create question set</button></div></form>}

 {state.kind==='questionSetDetails'&&<><div className="question-set-summary"><div><span>Category</span><b>{d.category}</b></div><div><span>Total questions</span><b>{(d.questions||[]).length}</b></div><div><span>Last updated</span><b>{d.updated}</b></div></div><p className="muted">{d.description||'Reusable question collection for building examinations.'}</p><div className="question-list-head"><h3>Questions in this set</h3><button className="btn primary compact" onClick={()=>openModal('bankQuestion','Add question',{setId:d.id,setTitle:d.title})}><Plus size={14}/> Add question</button></div>{(d.questions||[]).length===0?<div className="empty">No questions added yet. Select “Add question” to create the first question.</div>:<div className="bank-question-list">{d.questions.map((q:BankQuestion,i:number)=><div className="bank-question" key={q.id}><div className="bank-q-top"><b>Q{i+1}. {q.text}</b><Badge tone={q.difficulty==='Hard'?'red':q.difficulty==='Medium'?'orange':'green'}>{q.difficulty}</Badge></div><div className="bank-options">{q.options.map((o:string,j:number)=><span className={j===q.correct?'correct-option':''} key={j}>{String.fromCharCode(65+j)}. {o}{j===q.correct?' ✓':''}</span>)}</div><div className="bank-q-footer"><small>{q.marks} mark{q.marks===1?'':'s'} · Correct answer: {String.fromCharCode(65+q.correct)}</small><div><button className="text-btn" onClick={()=>openModal('bankQuestion','Edit question',{setId:d.id,setTitle:d.title,question:q})}>Edit</button><button className="text-btn danger-text" onClick={()=>onDeleteBankQuestion(d.id,q.id)}>Delete</button></div></div></div>)}</div>}<div className="modal-actions"><button className="btn secondary" onClick={()=>openModal('editQuestionSet','Edit question set',d)}>Edit set details</button><button className="btn secondary danger-outline" onClick={()=>onDeleteQuestionSet(d.id)}>Delete set</button><button className="btn primary" onClick={close}>Done</button></div></>}
 {state.kind==='bankQuestion'&&<form onSubmit={onSaveBankQuestion}><input type="hidden" name="setId" value={d.setId}/><input type="hidden" name="setTitle" value={d.setTitle}/><input type="hidden" name="questionId" value={d.question?.id||''}/><label>Question text</label><textarea name="text" required defaultValue={d.question?.text||''} placeholder="Enter the question..." rows={3}/><div className="form-grid"><div><label>Difficulty</label><select name="difficulty" defaultValue={d.question?.difficulty||'Easy'}><option>Easy</option><option>Medium</option><option>Hard</option></select></div><div><label>Marks</label><input name="marks" type="number" min="1" defaultValue={d.question?.marks||1}/></div></div>{[0,1,2,3].map(i=><div className="option-editor" key={i}><label>Option {String.fromCharCode(65+i)}</label><input name={'option'+i} required defaultValue={d.question?.options?.[i]||''} placeholder={`Enter option ${String.fromCharCode(65+i)}`}/></div>)}<label>Correct answer</label><select name="correct" defaultValue={String(d.question?.correct??0)}><option value="0">Option A</option><option value="1">Option B</option><option value="2">Option C</option><option value="3">Option D</option></select><label>Assign to examination</label><select name="examId" defaultValue="" disabled={Boolean(d.question)}><option value="">— Save to question bank only —</option>{exams.filter((exam:any)=>String(exam.status).toLowerCase()!=='completed').map((exam:any)=><option key={exam.id} value={exam.id}>{exam.title}{exam.code?` (${exam.code})`:''}</option>)}</select><div className="modal-note"><CheckCircle2 size={16}/> {d.question?'Editing updates the question-bank preview.':'The question will be saved to PostgreSQL. Select an examination to attach it immediately.'}</div><div className="modal-actions"><button type="button" className="btn secondary" onClick={close}>Cancel</button><button className="btn primary">Save question</button></div></form>}
 {state.kind==='editQuestionSet'&&<form onSubmit={onUpdateQuestionSet}><input type="hidden" name="id" value={d.id}/><label>Question set name</label><input name="title" required defaultValue={d.title}/><label>Category</label><select name="category" defaultValue={d.category}><option>Technical</option><option>Aptitude</option><option>General knowledge</option><option>Language</option></select><label>Description</label><textarea name="description" rows={3} defaultValue={d.description||''}/><div className="modal-actions"><button type="button" className="btn secondary" onClick={close}>Cancel</button><button className="btn primary">Save changes</button></div></form>}

 {state.kind==='examDetails'&&<><div className="exam-details-modal"><div className="exam-details-title"><div><span>EXAMINATION</span><h3>{d.title}</h3><small>{d.code||'Examination code not available'}</small></div><Badge tone={d.status==='Published'?'green':d.status==='Completed'?'blue':'gray'}>{d.status||'Unknown'}</Badge></div><div className="detail-list"><div><span>Scheduled date</span><b>{d.date||'Not scheduled'}</b></div><div><span>Scheduled time</span><b>{d.time||'Not scheduled'}</b></div><div><span>Duration</span><b>{d.duration?`${d.duration} minutes`:'Not specified'}</b></div><div><span>Assigned candidates</span><b>{d.candidates??0}</b></div><div><span>Examination status</span><Badge tone={d.status==='Published'?'green':d.status==='Completed'?'blue':'gray'}>{d.status||'Unknown'}</Badge></div><div><span>Exam ID</span><b>{d.id}</b></div></div><div className="exam-details-note"><ShieldCheck size={16}/><span>These details are displayed from the examination currently selected in Recent examination activity.</span></div></div><div className="modal-actions"><button className="btn secondary" onClick={close}>Close</button>{d.status==='Draft'&&<button className="btn primary" onClick={()=>{onPublish(d.id);close()}}>Publish examination</button>}{d.status==='Published'&&<button className="btn primary" onClick={onManageCandidates}>Manage candidates</button>}</div></>}
 {state.kind==='session'&&<><div className="session-preview"><div className="video-placeholder"><div className="video-person">{d.name.split(' ').map((x:string)=>x[0]).join('')}</div><span className="video-live"><i/> LIVE PREVIEW</span></div></div><div className="detail-list"><div><span>Candidate</span><b>{d.name}</b></div><div><span>Candidate ID</span><b>Candidate #24082</b></div><div><span>Session state</span><Badge tone="green">In progress</Badge></div><div><span>Proctoring signals</span><Badge tone="orange">Review recommended</Badge></div></div><div className="modal-note"><AlertTriangle size={17}/> This is a static frontend preview. Actual candidate video requires a WebRTC media server and backend session.</div><div className="modal-actions"><button className="btn secondary" onClick={close}>Close</button><button className="btn primary" onClick={()=>{notify(`Admin note saved for ${d.name}`);close()}}>Add admin note</button></div></>}
 {state.kind==='violation'&&<><div className="detail-list"><div><span>Activity</span><b>{d.title}</b></div><div><span>Candidate / Exam</span><b>{d.subject}</b></div><div><span>Severity</span><Badge tone={d.severity==='High'?'red':d.severity==='Medium'?'orange':'gray'}>{d.severity}</Badge></div><div><span>Detected</span><b>{d.time}</b></div><div><span>Current review status</span><b>{d.state}</b></div></div><div className="modal-note"><ShieldAlert size={17}/> AI-generated signals are indicators for human review, not automatic proof of misconduct.</div><div className="modal-actions"><button className="btn secondary" onClick={()=>onAlert(d.id,'Dismissed')}>Dismiss signal</button><button className="btn primary" onClick={()=>onAlert(d.id,'Reviewed')}>Mark reviewed <Check size={15}/></button></div></>}
 {state.kind==='resultDetails'&&<><div className="result-profile"><div className="candidate-avatar large">{d.name.split(' ').map((x:string)=>x[0]).join('')}</div><div><h3>{d.name}</h3><p>{d.email} · {d.id}</p></div><Badge tone={d.status==='Completed'?'green':d.status==='Flagged'?'red':'blue'}>{d.status}</Badge></div><div className="result-score-panel"><span>Final score</span><strong>{d.score==='—'?'Not available':d.score}</strong><small>{d.status==='Completed'?'Assessment submitted':d.status==='In progress'?'Assessment is still in progress':'No finalized score available'}</small></div><div className="detail-list"><div><span>Assigned examination</span><b>{d.assignedExam||'Graduate Engineering Assessment'}</b></div><div><span>Candidate ID</span><b>{d.id}</b></div><div><span>Last activity</span><b>{d.activity||'—'}</b></div><div><span>Review status</span><Badge tone={d.resultReviewed?'green':'orange'}>{d.resultReviewed?'Reviewed':'Pending review'}</Badge></div><div><span>Proctoring status</span><Badge tone={d.status==='Flagged'?'red':'green'}>{d.status==='Flagged'?'Flagged for review':'No active flag in demo data'}</Badge></div></div><div className="modal-note"><ShieldCheck size={17}/> This score is retrieved from the submitted examination result stored in PostgreSQL. Review proctoring evidence separately before making an academic decision.</div><div className="modal-actions result-actions"><button className="btn secondary" onClick={()=>onExportResult(d)}><Download size={15}/> Download result</button><button className="btn secondary" onClick={close}>Close</button>{!d.resultId&&!d.resultReviewed&&<button className="btn primary" disabled={d.status!=='Completed'} onClick={()=>onReviewResult(d.id)}><Check size={15}/> Mark reviewed</button>}</div></>}
 {state.kind==='help'&&<><p className="muted">Choose a help topic to see quick guidance for this frontend preview.</p><select value={helpTopic} onChange={e=>setHelpTopic(e.target.value)}><option>Getting started</option><option>Creating examinations</option><option>Live monitoring</option><option>Candidate portal</option></select><div className="help-answer">{helpTopic==='Creating examinations'?'Open Examinations and select Create examination. Save a draft, then add questions and candidates.':helpTopic==='Live monitoring'?'Open Live monitoring and select View session on a candidate card. The session detail is a static preview until video infrastructure is connected.':helpTopic==='Candidate portal'?'Use Preview as → Candidate. Test camera permission, read instructions, answer the sample questions and submit.':'Use the Admin workspace to manage examinations and the Candidate Portal to complete assigned assessments.'}</div><div className="modal-actions"><button className="btn primary" onClick={close}>Got it</button></div></>}
 {state.kind==='profile'&&<><div className="detail-list"><div><span>Name</span><b>Sai Kumar</b></div><div><span>Role</span><b>{'Account'}</b></div><div><span>Organization</span><b>TekGenie</b></div></div><div className="modal-actions"><button className="btn secondary" onClick={()=>openModal('changePassword','Change password')}>Change password</button><button className="btn primary" onClick={close}>Close</button></div></>}
 {state.kind==='changePassword'&&<form onSubmit={onChangeOwnPassword}><p className="muted">Enter your current password and choose an 8–12 character password with uppercase, lowercase, a number and a special character. All active sessions will be signed out after the change.</p><div className="field"><label>Current password</label><input name="current_password" type="password" autoComplete="current-password" required/></div><div className="field"><label>New password</label><input name="new_password" type="password" minLength={8} maxLength={12} pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).{8,12}" title="Use 8–12 characters with uppercase, lowercase, a number and a special character." autoComplete="new-password" required/></div><div className="field"><label>Confirm new password</label><input name="confirm_password" type="password" minLength={8} maxLength={12} pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).{8,12}" title="Use 8–12 characters with uppercase, lowercase, a number and a special character." autoComplete="new-password" required/></div><div className="modal-actions"><button type="button" className="btn secondary" onClick={close}>Cancel</button><button type="submit" className="btn primary">Update password</button></div></form>}
 </div></div>}

