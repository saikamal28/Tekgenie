import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BookOpen, Camera, Check, CheckCircle2, Clock, RefreshCw, ShieldCheck, Timer, Wifi } from 'lucide-react';
import { authApi, candidateExamApi } from './services/api';

type ExamRow = { assignment_id:string; exam_id:string; title:string; code:string; status:string; duration_minutes:number; scheduled_at?:string|null; pass_percentage?:number; assignment_status:string; attempt_status:string; available_until?:string|null; attempts_used?:number; attempt_limit?:number; attempts_remaining?:number; attempt_id?:string|null };
type Question = { question_id:string; prompt:string; question_type:string; options:any[]; marks:number; position:number };
type Attempt = { attempt_id:string; exam_id:string; started_at:string; expires_at:string; questions:Question[] };

export default function CandidatePortal({ notify, onProfile, onSignOut }: { notify:(message:string)=>void; onProfile:()=>void; onSignOut:()=>void }) {
  const [name,setName]=useState('Candidate');
  const [exams,setExams]=useState<ExamRow[]>([]);
  const [results,setResults]=useState<any[]>([]);
  const [notifications,setNotifications]=useState<any[]>([]);
  const [loading,setLoading]=useState(true);
  const [starting,setStarting]=useState(false);
  const [selected,setSelected]=useState<ExamRow|null>(null);
  const [attempt,setAttempt]=useState<Attempt|null>(null);
  const [answers,setAnswers]=useState<Record<string,string>>({});
  const [index,setIndex]=useState(0);
  const [step,setStep]=useState<'list'|'instructions'|'exam'|'review'|'complete'|'results'>('list');
  const [agreed,setAgreed]=useState(false);
  const [seconds,setSeconds]=useState(0);
  const [submitting,setSubmitting]=useState(false);
  const [camera,setCamera]=useState<'unchecked'|'ready'|'denied'>('unchecked');
  const [microphone,setMicrophone]=useState<'unchecked'|'ready'|'denied'>('unchecked');
  const [clockNow,setClockNow]=useState(()=>Date.now());
  const mediaStream=useRef<MediaStream|null>(null);
  const previewRef=useRef<HTMLVideoElement|null>(null);
  useEffect(()=>()=>{mediaStream.current?.getTracks().forEach(track=>track.stop());},[]);
  useEffect(()=>{const clock=window.setInterval(()=>setClockNow(Date.now()),1000);return()=>window.clearInterval(clock);},[]);
  useEffect(()=>{if(previewRef.current && mediaStream.current) previewRef.current.srcObject=mediaStream.current;},[step,camera]);

  const load=useCallback(async()=>{
    setLoading(true);
    try {
      const [user,assigned,history,notices]=await Promise.all([authApi.me(),candidateExamApi.assigned(),candidateExamApi.results(),candidateExamApi.notifications()]);
      setName(user.full_name || 'Candidate'); setExams(assigned); setResults(history); setNotifications(notices);
    } catch(e) { notify(e instanceof Error?e.message:'Unable to load candidate data'); }
    finally { setLoading(false); }
  },[]);
  useEffect(()=>{void load();},[load]);

  const submit=useCallback(async()=>{
    if(!attempt || submitting) return;
    setSubmitting(true);
    try {
      const result=await candidateExamApi.submit(attempt.attempt_id);
      setStep('complete');
      mediaStream.current?.getTracks().forEach(track=>track.stop()); mediaStream.current=null;
      notify('Examination submitted. Your result will be available only after the administrator publishes it.');
      const [assigned,history]=await Promise.all([candidateExamApi.assigned(),candidateExamApi.results()]);
      setExams(assigned); setResults(history);
    } catch(e) { notify(e instanceof Error?e.message:'Unable to submit examination'); }
    finally { setSubmitting(false); }
  },[attempt,submitting]);

  useEffect(()=>{
    if(step!=='exam' || !attempt) return;
    const tick=()=>{
      const remaining=Math.max(0,Math.floor((new Date(attempt.expires_at).getTime()-Date.now())/1000));
      setSeconds(remaining);
      if(remaining===0) void submit();
    };
    tick(); const timer=window.setInterval(tick,1000); return ()=>window.clearInterval(timer);
  },[step,attempt,submit]);

  async function testCamera(){
    try {
      if(!navigator.mediaDevices?.getUserMedia) throw new Error('Camera and microphone access requires HTTPS or localhost and a supported browser.');
      mediaStream.current?.getTracks().forEach(track=>track.stop());
      const stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720}},audio:true});
      if(!stream.getVideoTracks().some(t=>t.readyState==='live') || !stream.getAudioTracks().some(t=>t.readyState==='live')) throw new Error('Both camera and microphone must be active.');
      mediaStream.current=stream; setCamera('ready'); setMicrophone('ready');
      stream.getTracks().forEach(track=>{track.onended=()=>{setCamera('denied');setMicrophone('denied');notify('Camera or microphone was disconnected. The examination must be stopped and reviewed.');};});
      if(previewRef.current){previewRef.current.srcObject=stream; await previewRef.current.play().catch(()=>{});}
      notify('Camera and microphone are ready. Keep both enabled until you submit.');
    } catch(error) { mediaStream.current?.getTracks().forEach(t=>t.stop()); mediaStream.current=null; setCamera('denied'); setMicrophone('denied'); notify(error instanceof Error?error.message:'Camera and microphone permission are required.'); }
  }
  async function startExam(){
    if(!selected)return;
    if(isBeforeScheduledTime){notify(`This examination is scheduled to start on ${scheduledTimeLabel}. You can start it only at the scheduled date and time.`);return;}
    const stream=mediaStream.current;
    if(!stream || !stream.getVideoTracks().some(t=>t.readyState==='live') || !stream.getAudioTracks().some(t=>t.readyState==='live')){notify('Exam cannot start. Enable and test both camera and microphone first.'); await testCamera(); return;}
    setStarting(true);
    try {
      const data=await candidateExamApi.start(selected.assignment_id) as Attempt;
      setAttempt(data); setAnswers({}); setIndex(0); setStep('exam');
    } catch(e) { notify(e instanceof Error?e.message:'Unable to start examination'); }
    finally { setStarting(false); }
  }
  async function chooseAnswer(question:Question,option:any){
    const optionId=String(option.option_id ?? option.id ?? option.value ?? option.label ?? option.text ?? option);
    setAnswers(old=>({...old,[question.question_id]:optionId}));
    if(attempt){
      try { await candidateExamApi.saveAnswer(attempt.attempt_id,question.question_id,{option_id:optionId}); }
      catch(e) { notify(e instanceof Error?`Answer not saved: ${e.message}`:'Answer could not be saved'); }
    }
  }
  const current=attempt?.questions[index];
  const timerText=`${Math.floor(seconds/60).toString().padStart(2,'0')}:${(seconds%60).toString().padStart(2,'0')}`;
  const available=useMemo(()=>exams.filter(e=>e.status?.toLowerCase()==='published' && e.assignment_status==='assigned' && (e.attempts_remaining??1)>0),[exams]);
  const scheduledStart=selected?.scheduled_at ? new Date(selected.scheduled_at) : null;
  const scheduleValid=Boolean(scheduledStart && !Number.isNaN(scheduledStart.getTime()));
  const isBeforeScheduledTime=Boolean(selected && scheduleValid && clockNow < scheduledStart!.getTime() && selected.attempt_status!=='in_progress');
  const scheduledTimeLabel=scheduleValid ? scheduledStart!.toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}) : '';

  return <div className={`candidate-portal ${step==='exam'?'candidate-exam-mode':''}`}>
    <div className="candidate-top"><div className="brand"><div className="brand-symbol">T</div><div><b>TekGenie</b><small>SECURE EXAMINATION</small></div></div><span className="candidate-secure"><ShieldCheck size={14}/> Secure assessment environment</span><div className="candidate-account-actions"><button type="button" className="candidate-profile-button" onClick={onProfile} aria-label="Open profile and password settings">Profile</button><button type="button" className="candidate-logout-button" onClick={onSignOut}><span>Sign out</span></button></div>{step==='exam'&&<><div className="candidate-exam-header-title">{selected?.title??'Examination'}</div><div className="candidate-exam-header-timer"><Timer size={16}/>{timerText} <small>left</small></div></>}</div>
    {step==='list' && <>
      <div className="candidate-welcome"><div className="eyebrow">CANDIDATE PORTAL</div><h1>Welcome, {name}</h1><p>Your assigned examinations and result history are shown below.</p></div>
      <div className="candidate-content"><div className="reference-metrics candidate-exam-metrics"><div className="reference-metric"><div><span>Assigned examinations</span><BookOpen size={17}/></div><strong>{exams.length}</strong><small>Total assignment records</small></div><div className="reference-metric"><div><span>Completed</span><CheckCircle2 size={17}/></div><strong>{exams.filter(e=>e.attempt_status==='submitted').length}</strong><small>Submitted attempts</small></div><div className="reference-metric"><div><span>In progress</span><Clock size={17}/></div><strong>{exams.filter(e=>e.attempt_status==='in_progress').length}</strong><small>Active attempts</small></div></div>{notifications.length>0&&<section className="card" style={{marginBottom:16}}><div className="card-heading"><div><h3>Notifications</h3><p>Assignment updates and examination reminders</p></div><span className="badge blue">{notifications.filter((n:any)=>!n.read).length} unread</span></div>{notifications.slice(0,5).map((n:any)=><div key={n.id} className="activity-item"><div className="activity-icon blue"><CheckCircle2 size={16}/></div><div className="activity-copy"><b>{n.title}</b><span>{n.message}</span><small>{n.created_at?new Date(n.created_at).toLocaleString():''}</small></div>{!n.read&&<button className="text-btn" onClick={async()=>{try{await candidateExamApi.markNotificationRead(n.id);setNotifications(old=>old.map(x=>x.id===n.id?{...x,read:true}:x));}catch(e){notify(e instanceof Error?e.message:'Unable to update notification');}}}>Mark read</button>}</div>)}</section>}<section className="card exam-select-card"><div className="card-heading"><div><h3>Your assigned examinations</h3><p>Only examinations assigned to your account are displayed.</p></div><button className="btn secondary" onClick={()=>void load()}><RefreshCw size={15}/> Refresh</button></div>
        {loading?<p className="muted">Loading your examinations…</p>:exams.length===0?<p className="muted">No examinations have been assigned to your account yet.</p>:exams.map(exam=><label className="exam-choice" key={exam.assignment_id}><input type="radio" name="assigned-exam" checked={selected?.assignment_id===exam.assignment_id} onChange={()=>setSelected(exam)} disabled={exam.assignment_status!=='assigned'||(exam.attempt_status==='submitted'&&(exam.attempts_remaining??0)<=0)||exam.status?.toLowerCase()!=='published'||((exam as any).available_until&&clockNow>=new Date((exam as any).available_until).getTime())}/><div><b>{exam.title}</b><span>{exam.code} · Opens: {exam.scheduled_at?new Date(exam.scheduled_at).toLocaleString():'Immediately'}{(exam as any).available_until?` · Deadline: ${new Date((exam as any).available_until).toLocaleString()}`:''}</span><small><Clock size={13}/> {exam.duration_minutes} minutes · Attempts {(exam as any).attempts_used??0}/{(exam as any).attempt_limit??1} · {exam.attempt_status==='in_progress'?'In progress':exam.attempt_status==='submitted'?'Completed':exam.status}</small></div><strong>{exam.assignment_status!=='assigned'?'Cancelled':exam.attempt_status==='submitted'&&(exam.attempts_remaining??0)>0?'Retake available':exam.attempt_status==='submitted'?'Completed':(exam as any).available_until&&clockNow>=new Date((exam as any).available_until).getTime()?'Deadline passed':exam.status?.toLowerCase()!=='published'?'Not published':exam.attempt_status==='in_progress'?'Resume':'Assigned'}</strong></label>)}
        {selected&&<div className="exam-details"><div><span>Duration</span><b>{selected.duration_minutes} minutes</b></div><div><span>Passing score</span><b>{selected.pass_percentage??'—'}%</b></div><div><span>Status</span><b>{selected.attempt_status==='in_progress'?'In progress':isBeforeScheduledTime?'Scheduled':'Ready'}</b></div></div>}
        {isBeforeScheduledTime&&<div className="schedule-warning" role="alert"><Clock size={17}/><div><b>Examination not yet available</b><span>This examination is scheduled for <strong>{scheduledTimeLabel}</strong>. The start option will become available when the scheduled date and time arrive.</span></div></div>}
        <button className="btn primary full" disabled={!selected||starting||(selected.attempt_status==='submitted'&&(selected.attempts_remaining??0)<=0)||selected.assignment_status!=='assigned'||selected.status?.toLowerCase()!=='published'||isBeforeScheduledTime||Boolean((selected as any).available_until&&clockNow>=new Date((selected as any).available_until).getTime())} onClick={()=>setStep('instructions')}>{starting?'Opening…':isBeforeScheduledTime?'Available at scheduled time':selected?.attempt_status==='in_progress'?'Resume examination':selected?.attempt_status==='submitted'?'Start permitted retake':'Continue to system check'} <ArrowRight size={16}/></button>
      </section><section className="card system-check"><h3>System readiness</h3><p className="muted">Check your device before starting an assessment.</p><div className="check-row"><Camera/><div><b>Camera</b><small>{camera==='ready'?'Active and required':camera==='denied'?'Unavailable / denied':'Not checked'}</small></div></div><div className="check-row"><Wifi/><div><b>Microphone</b><small>{microphone==='ready'?'Active and required':microphone==='denied'?'Unavailable / denied':'Not checked'}</small></div></div><div className="check-row"><Wifi/><div><b>Network</b><small>Browser connectivity available</small></div></div><button className="btn secondary full" onClick={testCamera}><Camera size={15}/> Test camera and microphone</button><p className="muted">Both devices must remain enabled throughout the examination.</p></section></div>
      <section className="card candidate-history"><h3>Result history</h3>{results.length===0?<p className="muted">No published results are available yet.</p>:results.map(r=><div className="instruction-row" key={r.result_id}><span><Check size={14}/></span><div><b>{r.exam_title}</b><small>Result published · {r.submitted_at?new Date(r.submitted_at).toLocaleString():''}</small></div></div>)}</section>
    </>}
    {step==='instructions'&&<div className="instructions card"><div className="eyebrow">BEFORE YOU BEGIN</div><h1>Examination instructions</h1><p className="muted">Read the instructions and confirm before starting.</p>{['Keep your face clearly visible if camera monitoring is required.','Do not switch tabs or leave the examination window.','Do not communicate with other people during the assessment.','Your answers are saved to the server when selected.','Once submitted, the examination cannot be reopened.'].map((x,i)=><div className="instruction-row" key={i}><span>{i+1}</span>{x}</div>)}<label className="agree-row"><input type="checkbox" checked={agreed} onChange={e=>setAgreed(e.target.checked)}/> I have read and agree to the examination instructions.</label><div className="modal-actions"><button className="btn secondary" onClick={()=>setStep('list')}>Back</button><button className="btn primary" disabled={!agreed||starting||camera!=='ready'||microphone!=='ready'} onClick={async()=>{await startExam();}}>{starting?'Starting…':'I agree, start examination'} <ArrowRight size={16}/></button></div></div>}
    {step==='exam'&&attempt&&current&&<div className="exam-taking"><div className="exam-taking-head"><div className="exam-brand"><b>TekGenie <span>proctor</span></b><small>SECURE ASSESSMENT</small></div><div className="exam-title"><div className="eyebrow">{selected?.code??'ASSESSMENT'}</div><h2>{selected?.title??'Examination'}</h2></div><div className="timer-pill"><Timer size={17}/>{timerText}<small>left</small></div></div><div className="exam-workspace"><section className="card question-card"><div className="question-head"><span>QUESTION {index+1} OF {attempt.questions.length}</span><span>{current.marks} {current.marks===1?'mark':'marks'}</span></div><h2>{current.prompt}</h2>{(current.options||[]).map((option:any,i:number)=>{const id=String(option.option_id??option.id??option.value??option.label??option.text??option);const label=String(option.text??option.label??option.value??option.option_text??option);return <label className="answer-choice" key={id||i}><input type="radio" name={current.question_id} checked={answers[current.question_id]===id} onChange={()=>void chooseAnswer(current,option)}/>{label}</label>})}<div className="question-footer"><button className="btn secondary" disabled={index===0} onClick={()=>setIndex(v=>v-1)}>Previous</button>{index<attempt.questions.length-1?<button className="btn primary" onClick={()=>setIndex(v=>v+1)}>Next <ArrowRight size={15}/></button>:<button className="btn primary" onClick={()=>setStep('review')}>Review answers <ArrowRight size={15}/></button>}</div></section><aside className="exam-side"><section className="card exam-progress-card"><h3>QUESTIONS</h3><video ref={previewRef} autoPlay muted playsInline className="camera-preview" style={{width:"100%",objectFit:"cover"}}/><small className="muted">Camera and microphone are active for this assessment.</small><p>{Object.keys(answers).length} of {attempt.questions.length} answered</p><div className="progress-line"><i style={{width:`${Object.keys(answers).length/attempt.questions.length*100}%`}}/></div><small className="muted">Answers are saved automatically to the server.</small><button className="btn secondary full" onClick={()=>setStep('review')}>Review & submit</button></section><section className="card proctor-status-card"><h3>PROCTORING</h3><div className="proctor-state"><CheckCircle2 size={15}/> {camera==='ready'?'Camera on':'Camera unavailable'}</div><div className="proctor-state"><CheckCircle2 size={15}/> {microphone==='ready'?'Microphone on':'Microphone unavailable'}</div></section><button className="btn danger full submit-exam-button" onClick={()=>setStep('review')}>Review & submit</button></aside></div></div>}
    {step==='review'&&attempt&&<div className="instructions card"><div className="eyebrow">FINAL REVIEW</div><h1>Review your answers</h1>{attempt.questions.map((q,i)=><div className="instruction-row" key={q.question_id}><span>{i+1}</span><div><b>{q.prompt}</b><small>{answers[q.question_id]||'Not answered'}</small></div><button className="btn secondary" onClick={()=>{setIndex(i);setStep('exam')}}>Edit</button></div>)}<div className="modal-actions"><button className="btn secondary" onClick={()=>setStep('exam')}>Return to exam</button><button className="btn primary" disabled={submitting} onClick={()=>void submit()}>{submitting?'Submitting…':'Confirm submission'} <Check size={15}/></button></div></div>}
    {step==='complete'&&<div className="instructions card completion-card"><CheckCircle2 size={45}/><h1>Examination submitted</h1><p>Your answers have been submitted to TekGenie Proctor.</p><button className="btn primary" onClick={()=>{setAttempt(null);setSelected(null);setStep('list');void load()}}>Return to candidate portal</button></div>}
    {step==='results'&&<div className="card"><h2>Results</h2>{results.map(r=><p key={r.result_id}>{r.exam_title}: {r.percentage}% ({r.outcome})</p>)}</div>}
  </div>;
}
