// Notes remain ordinary, editable text in backups and on older devices.
// Only the small set of elements emitted below ever reaches the live page.
const noteFormat = (() => {
  const clean = s => s.replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ');
  const header = /^(?:例句|英文(?:例句)?|英语|原文|单词|词汇|短语|表达|English|Examples?)\s*[：:]?\s*(?:中文(?:翻译|意思)?|译文|翻译|含义|释义|意思|Chinese|Translation)$/i;
  const formula = /^([a-z]+(?: [a-z]+){0,3})\s*\+\s*(?:主语|动词|名词|形容词|宾语|从句|句子|人|物|doing\b|to\b)/i;

  function fromClipboard(html,plain){
    // A template is inert. Never insert clipboard elements, URLs, CSS or attributes.
    if(!html || html.length>500000)return clean(plain);
    const template=document.createElement('template');
    template.innerHTML=html;
    const root=template.content;
    root.querySelectorAll('button,svg,style,script,noscript,template,object,iframe,canvas,form,[hidden],[aria-hidden=true],[role=button]').forEach(n=>n.remove());
    if(plain && !root.querySelector('table,strong,b,em,i,code,ul,ol,blockquote,h1,h2,h3,h4,h5,h6,[style*="font-weight"]'))return clean(plain);
    const children=(el,depth)=>Array.from(el.childNodes,n=>read(n,depth+1)).join('');
    function read(node,depth){
      if(node.nodeType===3)return node.data.replace(/[\t\n\r ]+/g,' ');
      if(node.nodeType!==1 || depth>60)return '';
      const tag=node.localName;
      if(tag==='br')return '\n';
      if(tag==='pre')return '\n'+node.textContent+'\n';
      if(tag==='table'){
        const rows=Array.from(node.querySelectorAll('tr'),tr=>
          Array.from(tr.cells||[],cell=>children(cell,depth).trim().replace(/\s+/g,' ').replaceAll('|','\\|'))
        ).filter(r=>r.length);
        if(!rows.length)return '';
        if(node.querySelector('tr th,thead'))rows.splice(1,0,rows[0].map(()=> '---'));
        return '\n'+rows.map(cells=>'| '+cells.join(' | ')+' |').join('\n')+'\n';
      }
      const inner=children(node,depth);
      const text=inner.trim();
      if(!text)return inner;
      if(/^h[1-6]$/.test(tag))return '\n### '+text+'\n';
      if(tag==='li'){
        const parent=node.parentElement;
        const prefix=parent?.localName==='ol' ? (parent.start+Array.from(parent.children).indexOf(node))+'. ' : '- ';
        return prefix+text+'\n';
      }
      if(tag==='blockquote')return '\n'+text.replace(/^/gm,'> ')+'\n';
      if(/^(p|div|section|article|ul|ol|pre|header)$/.test(tag))return '\n'+text+'\n';
      const weight=node.style?.fontWeight;
      const bold=tag==='strong'||(tag==='b' && !weight)||weight==='bold'||Number(weight)>=600;
      const marker=tag==='code' ? '`' : bold ? '**' : tag==='i'||tag==='em' ? '*' : '';
      return marker && !text.includes('\n') && !text.startsWith(marker) ? inner.replace(text,()=>marker+text+marker) : inner;
    }
    const result=clean(children(root,0)).replace(/ *\n[ \n]*/g,'\n').trim();
    return result || clean(plain);
  }

  function inline(s,key){
    const token=/`([^`\n]+)`|\*\*([^*\n]+)\*\*|__([^_\n]+)__|\*([^*\n]+)\*/g;
    // For older copies of grammar tables the boldface is gone. Derive the
    // keyword only from an explicit pattern such as "as + 主语 + 动词".
    const plain=text=>key ? esc(text).replace(new RegExp('\\b'+key+'\\b','gi'),'<strong>$&</strong>') : esc(text);
    let out='',pos=0;
    for(const m of s.matchAll(token)){
      out+=plain(s.slice(pos,m.index));
      const tag=m[1]?'code':m[4]?'em':'strong';
      out+='<'+tag+'>'+esc(m[1]||m[2]||m[3]||m[4])+'</'+tag+'>';
      pos=m.index+m[0].length;
    }
    return out+plain(s.slice(pos));
  }

  function cells(line){
    if(line.includes('\t'))return line.split(/\t+/).map(s=>s.trim());
    if(!line.includes('|'))return null;
    const parts=line.replace(/^\||\|$/g,'').replaceAll('\\|','\0').split('|').map(s=>s.trim().replaceAll('\0','|'));
    return parts.length>1 ? parts : null;
  }
  function bilingual(line){
    if(!line || !/^[^\u3400-\u9fff]*[a-z]/i.test(line))return null;
    const pair=line.match(/^([^\u3400-\u9fff]+?)\s*([（(][\u3400-\u9fff].*[）)])$/) ||
      line.match(/^([^\u3400-\u9fff]+?[.!?]["'”]?|[^\u3400-\u9fff]+?\s)\s*([\u3400-\u9fff].+)$/);
    if(pair && !/[\u3400-\u9fff]/.test(pair[1]))return [pair[1].trim(),pair[2]];
    return null;
  }
  function readTable(lines,start){
    const first=cells(lines[start]), divider=cells(lines[start+1]||'');
    const ruled=first && divider && divider.length===first.length && divider.every(s=>/^:?-{2,}:?$/.test(s));
    const label=lines[start].replaceAll('**','').replaceAll('|',' ').trim();
    const titled=header.test(label)||/^(例句|英文例句|Examples?)\s*[：:]?$/i.test(label);
    let pos=start,head;
    if(ruled){head=first;pos+=2}
    else if(titled){
      head=first||['例句','中文'];pos++;
      if(lines[pos]==='中文')pos++;
    }
    const rows=[];
    while(pos<lines.length){
      const line=lines[pos];
      if(!line && titled){pos++;continue}
      if(!line || formula.test(line.replaceAll('**','')))break;
      let row=cells(line),consumed=1;
      if(row && pos!==start && !titled && !first)break;
      if(!row && !ruled && (titled || !first)){
        if(/^(?:[-*•+>]|#{1,6}|\d+[.)、])\s+/.test(line))break;
        row=bilingual(line);
        if(!row && /^[a-z"'“].*[.!?]$/i.test(line) && !/[\u3400-\u9fff]/.test(line) &&
          /^[\u3400-\u9fff]/.test(lines[pos+1]||'')){
          row=[line,lines[pos+1]];consumed=2;
        }
      }
      if(!row || row.length!==(head||rows[0]||row).length)break;
      pos+=consumed;
      rows.push(row);
    }
    if(!rows.length || (!head && rows.length<2))return null;
    return {head,rows,end:pos};
  }
  function table({head,rows},key){
    const count=rows[0].length;
    function tr(row,tag){
      return '<tr>'+row.map((cell,j)=>'<'+tag+(tag==='th'?' scope="col"':'')+'>'+
        inline(cell,tag==='td' && !j?key:null)+'</'+tag+'>').join('')+'</tr>';
    }
    return '<table class="'+(count===2?'note-pairs':'note-data')+'">'+
      (head?'<thead>'+tr(head,'th')+'</thead>':'')+'<tbody>'+rows.map(r=>tr(r,'td')).join('')+'</tbody></table>';
  }
  function render(text){
    const lines=clean(text).split('\n').map(s=>s.trim());
    let key='',out='',paragraph=[];
    const flush=()=>{
      if(paragraph.length)out+='<p>'+inline(paragraph.join('\n'))+'</p>';
      paragraph=[];
    };
    for(let i=0;i<lines.length;){
      const s=lines[i];
      if(!s){flush();i++;continue}
      const pattern=formula.exec(s.replaceAll('**','').replaceAll('`',''));
      if(pattern)key=pattern[1];
      if(pattern || /^#{1,6}\s+/.test(s)){
        flush();out+='<h4>'+inline(s.replace(/^#{1,6}\s+/,''))+'</h4>';i++;continue;
      }
      const grid=readTable(lines,i);
      if(grid){flush();out+=table(grid,key);i=grid.end;continue}
      const bullet=/^[-*•+]\s+/, numbered=/^\d+[.)、]\s+/;
      if(bullet.test(s) || numbered.test(s)){
        flush();
        const ordered=numbered.test(s),prefix=ordered?numbered:bullet;
        out+=ordered?'<ol start="'+parseInt(s,10)+'">':'<ul>';
        while(i<lines.length && prefix.test(lines[i]))out+='<li>'+inline(lines[i++].replace(prefix,''))+'</li>';
        out+=ordered?'</ol>':'</ul>';
        continue;
      }
      if(/^>\s+/.test(s)){flush();out+='<blockquote>'+inline(s.slice(2))+'</blockquote>'}
      else paragraph.push(s);
      i++;
    }
    flush();
    return out;
  }
  return {fromClipboard,render};
})();
