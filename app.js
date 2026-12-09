import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { TextToSpeech } from '@capacitor-community/text-to-speech';

const $=id=>document.getElementById(id);
const isNativeAndroid=()=>Capacitor.isNativePlatform() && Capacitor.getPlatform()==='android';
const DB_NAME='gyanova-study-db', STORE='notes';
let db, currentAnswer='', currentQuestion='', recognition=null, listening=false, toastTimer;
const defaults=[];
const getSettings=()=>({mode:localStorage.getItem('gyanova_mode')||'notes',key:localStorage.getItem('gyanova_key')||'',model:localStorage.getItem('gyanova_model')||'gemini-2.0-flash',rate:Number(localStorage.getItem('gyanova_rate')||'.95'),auto:localStorage.getItem('gyanova_auto')!=='false'});
function toast(msg){$('toast').textContent=msg;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2800)}
function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,1);req.onupgradeneeded=()=>{const d=req.result;if(!d.objectStoreNames.contains(STORE))d.createObjectStore(STORE,{keyPath:'id'});};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
function tx(mode='readonly'){return db.transaction(STORE,mode).objectStore(STORE)}
function allNotes(){return new Promise((resolve,reject)=>{const r=tx().getAll();r.onsuccess=()=>resolve(r.result.sort((a,b)=>(b.updated||0)-(a.updated||0)));r.onerror=()=>reject(r.error);});}
function putNote(n){return new Promise((resolve,reject)=>{const r=tx('readwrite').put(n);r.onsuccess=()=>resolve();r.onerror=()=>reject(r.error);});}
function delNote(id){return new Promise((resolve,reject)=>{const r=tx('readwrite').delete(id);r.onsuccess=()=>resolve();r.onerror=()=>reject(r.error);});}
function switchTab(name){document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.tab===name));document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active',p.id==='panel-'+name));if(name==='library')renderNotes();}
document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>switchTab(b.dataset.tab)));
document.querySelectorAll('.quick-card').forEach(b=>b.addEventListener('click',()=>switchTab(b.dataset.tab)));
async function renderNotes(){const notes=await allNotes(),q=$('noteSearch').value.toLowerCase();$('noteCount').textContent=notes.length;const filtered=notes.filter(n=>(n.title+' '+n.content).toLowerCase().includes(q));$('notesList').innerHTML='';if(!filtered.length){$('notesList').innerHTML='<div class="empty">No notes found. Scan a page or create your first note.</div>';return;}filtered.forEach(n=>{const el=document.createElement('div');el.className='note-item';const h=document.createElement('h4');h.textContent=n.title;const p=document.createElement('p');p.textContent=n.content;const actions=document.createElement('div');actions.className='note-actions';const edit=document.createElement('button');edit.className='btn ghost';edit.textContent='Edit';edit.onclick=()=>editNote(n);const ask=document.createElement('button');ask.className='btn ghost';ask.textContent='Ask from this';ask.onclick=()=>{$('question').value='Explain '+n.title+' based on my notes';switchTab('ask');};const del=document.createElement('button');del.className='btn ghost';del.textContent='Delete';del.onclick=async()=>{if(confirm('Delete this note?')){await delNote(n.id);renderNotes();toast('Note deleted');}};actions.append(edit,ask,del);el.append(h,p,actions);$('notesList').append(el);});}
$('noteSearch').addEventListener('input',renderNotes);
function openEditor(note={}){$('editHeading').textContent=note.id?'Edit note':'New note';$('editId').value=note.id||'';$('editTitle').value=note.title||'';$('editContent').value=note.content||'';$('editDialog').showModal();}
$('newNote').onclick=()=>openEditor();
$('saveNote').onclick=async e=>{e.preventDefault();const title=$('editTitle').value.trim(),content=$('editContent').value.trim();if(!title||!content){toast('Enter a title and note content');return;}await putNote({id:$('editId').value||crypto.randomUUID(),title,content,updated:Date.now()});$('editDialog').close();renderNotes();toast('Note saved');};
function editNote(n){openEditor(n);}
function keywords(q){return q.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,' ').split(/\s+/).filter(w=>w.length>2);}
async function findNotes(q){const ns=await allNotes(),words=keywords(q);return ns.map(n=>{const hay=(n.title+' '+n.content).toLowerCase();let score=0;words.forEach(w=>{if(hay.includes(w))score+=hay.split(w).length-1;});return {...n,score};}).filter(n=>n.score>0).sort((a,b)=>b.score-a.score).slice(0,5);}
async function askAI(q,context){const s=getSettings();if(!s.key)throw new Error('Add your Gemini API key in Settings to use online AI.');const prompt=`You are Gyanova, a careful and encouraging study tutor. Answer in the user's selected language (${ $('language').selectedOptions[0].text }). Prefer the supplied study notes, clearly distinguish note facts from general explanation, use simple language and practical examples. If notes do not contain the answer, say so and then give a general explanation. Do not invent facts.\n\nSTUDY NOTES:\n${context||'(No matching notes found)'}\n\nSTUDENT QUESTION:\n${q}`;
 const url=`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(s.model)}:generateContent?key=${encodeURIComponent(s.key)}`;
 const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:.35,maxOutputTokens:1300}})});
 const data=await res.json();if(!res.ok)throw new Error(data.error?.message||`AI request failed (${res.status})`);const answer=data.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('\n').trim();if(!answer)throw new Error('AI returned an empty answer.');return answer;}
async function searchAnswer(){const q=$('question').value.trim();if(!q){toast('Please type or speak a question');return;}currentQuestion=q;$('askBtn').disabled=true;$('askBtn').textContent='Thinking…';try{const matches=await findNotes(q),context=matches.map(n=>`[${n.title}]\n${n.content}`).join('\n\n');const settings=getSettings();let answer,source;if(settings.mode==='gemini'){try{answer=await askAI(q,context);source=matches.length?'ONLINE AI + YOUR NOTES':'ONLINE AI';}catch(e){if(matches.length){answer='Online AI could not be reached: '+e.message+'\n\nHere is the closest matching note:\n\n'+matches[0].content;source='LOCAL NOTES FALLBACK';}else throw e;}}else if(matches.length){answer=matches.map(n=>`${n.title}\n${n.content}`).join('\n\n──────────\n\n');source='YOUR SAVED NOTES';}else{answer='I could not find this question in your saved notes. Add relevant notes or enable Online AI in Settings to get a general explanation.';source='NO MATCHING NOTE';}
 currentAnswer=answer;$('answer').textContent=answer;$('answerSource').textContent=source;$('answerCard').classList.remove('hidden');$('correctionArea').classList.add('hidden');if(getSettings().auto)speak(answer);}catch(e){toast(e.message);}finally{$('askBtn').disabled=false;$('askBtn').textContent='✦ Get answer';}}
$('askBtn').onclick=searchAnswer;
async function speak(text){
 if(!text)return;
 const lang=$('language').value, rate=getSettings().rate;
 if(isNativeAndroid()){
   try{
     await TextToSpeech.stop();
     let speechLang=lang;
     if(lang==='as-IN'){
       try{
         const supported=await TextToSpeech.getSupportedLanguages();
         if(!(supported.languages||[]).some(code=>code.toLowerCase()==='as-in')){
           speechLang='hi-IN';
           toast('Assamese voice is not installed; using Hindi voice instead.');
         }
       }catch(e){speechLang='hi-IN';}
     }
     await TextToSpeech.speak({text,lang:speechLang,rate,pitch:1.0,volume:1.0});
   }catch(e){
     toast('Android voice unavailable for '+lang+'. Check Google Speech Services / Text-to-Speech settings.');
   }
   return;
 }
 if(!('speechSynthesis'in window)){toast('Text-to-speech is not supported on this device');return;}
 window.speechSynthesis.cancel();
 const u=new SpeechSynthesisUtterance(text);u.lang=lang;u.rate=rate;
 const voices=window.speechSynthesis.getVoices();
 const v=voices.find(x=>x.lang.toLowerCase()===lang.toLowerCase())||voices.find(x=>x.lang.toLowerCase().startsWith(lang.slice(0,2).toLowerCase()));
 if(v)u.voice=v;u.onerror=()=>toast('Speech voice is unavailable on this device');window.speechSynthesis.speak(u);
}
$('speakBtn').onclick=()=>speak(currentAnswer);
$('stopBtn').onclick=async()=>{try{if(isNativeAndroid())await TextToSpeech.stop();else window.speechSynthesis?.cancel();}catch(e){toast('Could not stop audio');}};$('copyAnswer').onclick=async()=>{try{await navigator.clipboard.writeText(currentAnswer);toast('Answer copied');}catch{toast('Copy not available');}};
$('saveAnswer').onclick=()=>openEditor({title:currentQuestion.slice(0,80)||'Study answer',content:currentAnswer});
$('correctBtn').onclick=()=>{$('correction').value=currentAnswer;$('correctionArea').classList.toggle('hidden');};
$('saveCorrection').onclick=async()=>{const text=$('correction').value.trim();if(!text)return toast('Write the corrected answer first');await putNote({id:crypto.randomUUID(),title:'Correction: '+currentQuestion.slice(0,85),content:`Question: ${currentQuestion}\n\nCorrect answer:\n${text}`,updated:Date.now()});currentAnswer=text;$('answer').textContent=text;$('answerSource').textContent='SAVED CORRECTION';$('correctionArea').classList.add('hidden');toast('Correction saved as a note');};
async function resetMicUI(message='Or type your question below'){
 listening=false;$('mic').classList.remove('listening');$('mic').querySelector('small').textContent='Tap to speak';$('micStatus').textContent=message;
}
$('mic').onclick=async()=>{
 if(listening){
   try{if(isNativeAndroid())await SpeechRecognition.stop();else recognition?.stop();}catch(e){}
   await resetMicUI('Stopped listening');return;
 }
 $('micStatus').textContent='Checking microphone permission…';
 $('mic').classList.add('listening');$('mic').querySelector('small').textContent='Listening…';
 try{
   let transcript='';
   if(isNativeAndroid()){
     const permission=await SpeechRecognition.requestPermissions();
     if(permission.speechRecognition!=='granted'){
       await resetMicUI('Microphone permission denied. Allow it in Android Settings → Apps → Gyanova → Permissions.');
       toast('Please allow microphone permission for Gyanova');return;
     }
     listening=true;$('micStatus').textContent='Android voice recognition is opening…';
     transcript=await new Promise(async(resolve,reject)=>{
       let latest='',finished=false,partialHandle=null,stateHandle=null;
       const finish=(value)=>{if(finished)return;finished=true;clearTimeout(fallbackTimer);partialHandle?.remove();stateHandle?.remove();resolve(value||'');};
       const fallbackTimer=setTimeout(()=>finish(latest),45000);
       try{
         partialHandle=await SpeechRecognition.addListener('partialResults',event=>{
           const match=(event.matches||[])[0];if(match)latest=match;
         });
         stateHandle=await SpeechRecognition.addListener('listeningState',event=>{
           if(event.status==='stopped')finish(latest);
         });
         await SpeechRecognition.start({language:$('language').value,maxResults:1,prompt:'Speak your study question',popup:true,partialResults:true});
       }catch(err){clearTimeout(fallbackTimer);partialHandle?.remove();stateHandle?.remove();reject(err);}
     });
   }else{
     const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
     if(!SR){await resetMicUI('Speech recognition is not available in this browser.');toast('Voice input is not supported here');return;}
     recognition=new SR();recognition.lang=$('language').value;recognition.interimResults=false;recognition.maxAlternatives=1;
     transcript=await new Promise((resolve,reject)=>{
       recognition.onstart=()=>{listening=true;$('micStatus').textContent='Listening… speak your question';};
       recognition.onresult=e=>resolve(e.results?.[0]?.[0]?.transcript||'');
       recognition.onerror=e=>reject(new Error(e.error||'Speech recognition failed'));
       recognition.onend=()=>{listening=false;};
       recognition.start();
     });
   }
   if(transcript){$('question').value=transcript;await resetMicUI('Question recognized');await searchAnswer();}
   else await resetMicUI('No speech detected. Tap the microphone and try again.');
 }catch(e){
   await resetMicUI('Mic error: '+(e.message||'Please try again'));
   toast('Microphone error: '+(e.message||'Please try again'));
 }
};
function progress(p,msg){$('scanProgress').classList.remove('hidden');$('progressBar').style.width=Math.round(p*100)+'%';$('scanStatus').textContent=msg;}
async function ocrImage(file){if(!window.Tesseract)throw new Error('OCR library did not load. Connect to the internet and reload.');const result=await Tesseract.recognize(file,'eng+hin',{logger:m=>{if(m.status==='recognizing text')progress(m.progress,'Reading image… '+Math.round(m.progress*100)+'%');}});return result.data.text.trim();}
async function pdfText(file){if(!window.pdfjsLib)throw new Error('PDF.js did not load. Connect to the internet and reload.');const pdf=await pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;let out='';for(let p=1;p<=pdf.numPages;p++){progress(p/pdf.numPages,`Reading PDF page ${p} of ${pdf.numPages}…`);const page=await pdf.getPage(p),tc=await page.getTextContent();let text=tc.items.map(i=>i.str).join(' ').trim();if(!text){const viewport=page.getViewport({scale:2}),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');canvas.width=viewport.width;canvas.height=viewport.height;await page.render({canvasContext:ctx,viewport}).promise;const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));text=await ocrImage(blob);}out+=`\n\n--- PAGE ${p} ---\n${text}`;}return out.trim();}
async function processFiles(fileList){const files=[...fileList];if(!files.length)return;if(!$('importTitle').value)$('importTitle').value=files[0].name.replace(/\.[^.]+$/,'');let result=$('importText').value.trim();try{for(let i=0;i<files.length;i++){const f=files[i];progress(i/files.length,`Processing ${i+1}/${files.length}: ${f.name}`);let text='';if(f.type.startsWith('image/'))text=await ocrImage(f);else if(f.type==='application/pdf'||f.name.toLowerCase().endsWith('.pdf'))text=await pdfText(f);else if(f.type.startsWith('text/')||/\.(txt|md)$/i.test(f.name))text=await f.text();else throw new Error('Unsupported file: '+f.name);if(text)result+=(result?'\n\n':'')+`===== ${f.name} =====\n${text}`;} $('importText').value=result;progress(1,`Complete. Processed ${files.length} file(s). Review the text and save it.`);}catch(e){progress(0,'Scan error: '+e.message);toast(e.message);}}
$('cameraFiles').onchange=e=>processFiles(e.target.files);$('galleryFiles').onchange=e=>processFiles(e.target.files);
$('saveImported').onclick=async()=>{const title=$('importTitle').value.trim(),content=$('importText').value.trim();if(!title||!content)return toast('Add a title and scan/paste some text');await putNote({id:crypto.randomUUID(),title,content,updated:Date.now()});$('importTitle').value='';$('importText').value='';$('cameraFiles').value='';$('galleryFiles').value='';$('scanProgress').classList.add('hidden');toast('Imported note saved');switchTab('library');};
$('clearImport').onclick=()=>{$('importTitle').value='';$('importText').value='';$('scanProgress').classList.add('hidden');};
$('exportBtn').onclick=async()=>{const data=await allNotes(),blob=new Blob([JSON.stringify({app:'Gyanova Smart Study Studio',version:1,exportedAt:new Date().toISOString(),notes:data},null,2)],{type:'application/json'});download(blob,'gyanova-backup.json');toast('Backup exported');};
function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
$('importBackup').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const data=JSON.parse(await f.text());if(!Array.isArray(data.notes))throw new Error('Invalid backup file');for(const n of data.notes)if(n.title&&n.content)await putNote({...n,id:n.id||crypto.randomUUID(),updated:n.updated||Date.now()});renderNotes();toast('Backup imported');}catch(err){toast('Import failed: '+err.message);}e.target.value='';};
function syncSettings(){const s=getSettings();$('aiMode').value=s.mode;$('apiKey').value=s.key;$('modelName').value=s.model;$('speechRate').value=s.rate;$('rateOut').textContent=s.rate+'×';$('autoSpeak').checked=s.auto;$('aiSettings').classList.toggle('hidden',s.mode!=='gemini');}
$('settingsOpen').onclick=()=>{syncSettings();$('settingsDialog').showModal();};$('aiMode').onchange=()=>$('aiSettings').classList.toggle('hidden',$('aiMode').value!=='gemini');$('speechRate').oninput=()=>$('rateOut').textContent=$('speechRate').value+'×';
$('saveSettings').onclick=e=>{e.preventDefault();localStorage.setItem('gyanova_mode',$('aiMode').value);localStorage.setItem('gyanova_key',$('apiKey').value.trim());localStorage.setItem('gyanova_model',$('modelName').value.trim()||'gemini-2.0-flash');localStorage.setItem('gyanova_rate',$('speechRate').value);localStorage.setItem('gyanova_auto',$('autoSpeak').checked);$('settingsDialog').close();toast('Settings saved on this device');};

// Gyanova practice studio and daily planner (stored locally on this device)
const readLocal=(key,fallback=[])=>{try{return JSON.parse(localStorage.getItem('gyanova_'+key)||JSON.stringify(fallback));}catch{return fallback;}};
const writeLocal=(key,value)=>localStorage.setItem('gyanova_'+key,JSON.stringify(value));
let flashcards=readLocal('flashcards'), flashIndex=0, flashShowingBack=false;
let quizItems=readLocal('quiz_items'), quizIndex=0, quizChoice=-1;
let goals=readLocal('study_goals');
function renderFlash(){const face=$('flashFace');if(!face)return;if(!flashcards.length){face.textContent='No flashcards yet. Create your first card above.';$('flashCount').textContent='0 cards';return;}const c=flashcards[flashIndex];face.textContent=flashShowingBack?c.back:c.front;$('flashCount').textContent=`Card ${flashIndex+1} of ${flashcards.length} · ${flashShowingBack?'Answer':'Question'}`;}
$('addFlash')?.addEventListener('click',()=>{const front=$('flashFront').value.trim(),back=$('flashBack').value.trim();if(!front||!back)return toast('Add both question and answer');flashcards.push({front,back});writeLocal('flashcards',flashcards);$('flashFront').value='';$('flashBack').value='';flashIndex=flashcards.length-1;flashShowingBack=false;renderFlash();toast('Flashcard saved');});
$('flipFlash')?.addEventListener('click',()=>{if(!flashcards.length)return;flashShowingBack=!flashShowingBack;renderFlash();});
$('prevFlash')?.addEventListener('click',()=>{if(!flashcards.length)return;flashIndex=(flashIndex-1+flashcards.length)%flashcards.length;flashShowingBack=false;renderFlash();});
$('nextFlash')?.addEventListener('click',()=>{if(!flashcards.length)return;flashIndex=(flashIndex+1)%flashcards.length;flashShowingBack=false;renderFlash();});
function renderQuiz(){if(!$('quizPrompt'))return;if(!quizItems.length){$('quizPrompt').textContent='No quiz questions yet. Add your first question above.';$('quizOptions').innerHTML='';$('quizFeedback').textContent='';return;}const q=quizItems[quizIndex];$('quizPrompt').textContent=`${quizIndex+1}/${quizItems.length} · ${q.question}`;$('quizOptions').innerHTML='';q.options.forEach((o,i)=>{const b=document.createElement('button');b.className='quiz-option'+(quizChoice===i?' selected':'');b.textContent=String.fromCharCode(65+i)+'. '+o;b.addEventListener('click',()=>{quizChoice=i;renderQuiz();});$('quizOptions').append(b);});$('quizFeedback').textContent='Select an answer, then tap Check answer.';}
$('addQuiz')?.addEventListener('click',()=>{const question=$('quizQuestion').value.trim(),options=[$('quizA').value.trim(),$('quizB').value.trim(),$('quizC').value.trim()];if(!question||options.some(x=>!x))return toast('Fill question and all three options');quizItems.push({question,options,correct:Number($('quizCorrect').value)});writeLocal('quiz_items',quizItems);$('quizQuestion').value='';$('quizA').value='';$('quizB').value='';$('quizC').value='';quizIndex=quizItems.length-1;quizChoice=-1;renderQuiz();toast('Question saved');});
$('checkQuiz')?.addEventListener('click',()=>{if(!quizItems.length||quizChoice<0)return toast('Choose an option first');const q=quizItems[quizIndex];$('quizFeedback').textContent=quizChoice===q.correct?'✓ Correct answer!':'Not quite. Correct answer: '+q.options[q.correct];$('quizFeedback').style.color=quizChoice===q.correct?'#69e5b6':'#ffb4a8';});
$('nextQuiz')?.addEventListener('click',()=>{if(!quizItems.length)return;quizIndex=(quizIndex+1)%quizItems.length;quizChoice=-1;renderQuiz();});
function renderGoals(){if(!$('goalList'))return;$('goalList').innerHTML='';goals.forEach((g,i)=>{const row=document.createElement('label');row.className='goal-row';const check=document.createElement('input');check.type='checkbox';check.checked=!!g.done;check.addEventListener('change',()=>{goals[i].done=check.checked;writeLocal('study_goals',goals);renderGoals();});const span=document.createElement('span');span.textContent=g.text;span.className=g.done?'goal-done':'';const del=document.createElement('button');del.type='button';del.className='goal-delete';del.textContent='×';del.addEventListener('click',()=>{goals.splice(i,1);writeLocal('study_goals',goals);renderGoals();});row.append(check,span,del);$('goalList').append(row);});const done=goals.filter(g=>g.done).length;$('goalCount').textContent=`${done}/${goals.length} completed`;$('streakText').textContent=goals.length&&done===goals.length?'All goals completed. Excellent work!':`${done} of ${goals.length} goals completed today.`;}
$('addGoal')?.addEventListener('click',()=>{const text=$('goalInput').value.trim();if(!text)return toast('Write a study goal');goals.push({text,done:false});writeLocal('study_goals',goals);$('goalInput').value='';renderGoals();});
renderFlash();renderQuiz();renderGoals();

if('serviceWorker'in navigator&&location.protocol.startsWith('http')&&!isNativeAndroid())window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
(async()=>{try{db=await openDB();if(!(await allNotes()).length)for(const n of defaults)await putNote(n);await renderNotes();syncSettings();}catch(e){toast('Local database unavailable: '+e.message);}})();
