import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const demo = JSON.parse(readFileSync(new URL('../src/data/exams/demo-advanced.json', import.meta.url), 'utf8'));
import type { Question } from '../src/exam';
const questions=demo as Question[];
test('advanced demo, keyboard move, tools, case lock and score report',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');
  await page.getByLabel('Exam',{exact:true}).selectOption('demo');
  await expect(page.getByText('Exam Length: 30 minutes',{exact:false})).toBeVisible();
  await page.getByRole('button',{name:'Begin Exam',exact:true}).click();
  await page.getByRole('button',{name:'Skip check-in (practice)',exact:true}).click();
  await page.getByLabel('I have read and accept').check();
  await page.getByRole('button',{name:'Accept and Begin Exam'}).click();
  await page.getByRole('button',{name:'Calculator',exact:true}).click();
  const calc=page.getByRole('dialog',{name:'Calculator',exact:true});
  await calc.getByRole('button',{name:'7',exact:true}).click();
  await calc.getByRole('button',{name:'+',exact:true}).click();
  await calc.getByRole('button',{name:'8',exact:true}).click();
  await calc.getByRole('button',{name:'=',exact:true}).click();
  await expect(calc.getByLabel('Calculator display')).toHaveText('15');
  await page.getByLabel('Close calculator').click();
  await page.getByRole('button',{name:'Whiteboard',exact:true}).click();
  const canvas=page.getByLabel('Drawing canvas');const box=(await canvas.boundingBox())!;
  await page.mouse.move(box.x+20,box.y+20);await page.mouse.down();await page.mouse.move(box.x+100,box.y+80);await page.mouse.up();
  const saved=await page.evaluate(()=>Object.keys(sessionStorage).find(k=>k.startsWith('certiprep.whiteboard.')));
  expect(saved).toBeTruthy();
  await page.getByLabel('Close whiteboard').click();
  for(let i=0;i<questions.length;i++){
    const q=questions[i];
    await expect(page.getByRole('heading',{name:`Question ${i+1}`,exact:true})).toBeVisible();
    if(q.type==='dragdrop'){
      for(const a of q.answer){const [item,target]=a.split(':');await page.getByLabel('Item',{exact:true}).selectOption(item);await page.getByLabel('Destination',{exact:true}).selectOption(target);await page.getByRole('button',{name:'Move to',exact:true}).focus();await page.keyboard.press('Enter');}
      if(i===2)await page.screenshot({path:'test-results/advanced-dragdrop.png',fullPage:true});
    }else if(q.type==='hotspot'){
      for(const a of q.answer){const [key,value]=a.split(':');const row=q.rows!.find(r=>r.key===key)!;if(q.variant==='dropdown')await page.getByLabel(row.text,{exact:true}).selectOption(value);else await page.getByRole('group',{name:row.text,exact:true}).getByRole('radio',{name:value==='yes'?'Yes':'No',exact:true}).check();}
    }else{for(const key of q.answer)await page.locator(`input[value="${key}"]`).check();}
    if(i===6){await page.getByRole('tab',{name:'Requirements',exact:true}).click();await expect(page.getByRole('tabpanel')).toContainText('Keep blob data private');await page.getByRole('button',{name:'Review',exact:true}).click();await expect(page.getByRole('dialog',{name:'Leave case study?'})).toBeVisible();await page.getByRole('button',{name:'Stay in case study'}).click();await page.screenshot({path:'test-results/advanced-case.png',fullPage:true});}
    if(i===4){await page.reload();await expect(page.getByRole('heading',{name:'Question 5',exact:true})).toBeVisible();}
    await page.getByRole('button',{name:'Next',exact:true}).click();
    if(i===8){await page.getByRole('button',{name:'Leave section',exact:true}).click();await expect(page.getByRole('button',{name:'Previous',exact:true})).toBeDisabled();await page.reload();await expect(page.getByRole('button',{name:'Previous',exact:true})).toBeDisabled();}
  }
  await expect(page.getByRole('button',{name:'Question 7 (Section closed) Complete',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'End Review',exact:true}).click();await page.getByRole('button',{name:'Continue to Submit'}).click();await page.getByRole('button',{name:'Submit Exam',exact:true}).click();
  await expect(page.getByText('10 of 10 questions correct')).toBeVisible();await page.reload();await expect(page.getByRole('heading',{name:'Exam result: PASS'})).toBeVisible();expect(errors).toEqual([]);
});
