// Use the same selection and bubble as the learner. Range lets the shared
// editor tests choose an exact substring, even on a narrow phone viewport.
async function selectText(page,selector='.banner h2',text,occurrence=0){
  const passage=page.locator(selector).first();
  await passage.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest'}));
  await passage.evaluate((el,{text,occurrence})=>{
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    const range=document.createRange();
    range.selectNodeContents(el);
    if(text){
      let start=-1;
      for(let j=0;j<=occurrence;j++){
        start=el.textContent.indexOf(text,start+1);
        if(start===-1)throw Error('Missing selection '+text);
      }
      let at=0;
      for(let node;(node=walker.nextNode());){
        if(at<=start && at+node.length>start)range.setStart(node,start-at);
        if(at+node.length>=start+text.length){
          range.setEnd(node,start+text.length-at);
          break;
        }
        at+=node.length;
      }
    }
    const selection=getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  },{text,occurrence});
  await page.locator('.comment-pin').waitFor();
}
async function compose(page,...args){
  await selectText(page,...args);
  await page.locator('.comment-pin').click();
  await page.locator('#note-editor').waitFor();
}
module.exports={selectText,compose};
