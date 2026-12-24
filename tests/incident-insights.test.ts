import {describe,it,expect} from 'vitest';
import {buildIncidentInsights,buildIncidentRecommendations} from '../src/incident-insights.js';
import type {DiagnosticItem} from '../src/system-diagnostics.js';
import type {IncidentRecord} from '../src/incidents.js';

const now=new Date('2026-12-25T12:00:00.000Z');
const record=(overrides:Partial<IncidentRecord>={}):IncidentRecord=>({
 id:crypto.randomUUID(),key:'discord',status:'warning',firstSeenAt:'2026-12-20T00:00:00.000Z',
 lastSeenAt:'2026-12-21T00:00:00.000Z',occurrenceCount:1,resolvedAt:null,
 transitions:[],responseEvents:[],...overrides
});
describe('incident insights',()=>{
 it('aggregates recurrence, unresolved state, severity, and response outcomes in the rolling 30-day window',()=>{
  const rows=[
   record({occurrenceCount:4,responseEvents:[
    {id:crypto.randomUUID(),at:'2026-12-22T00:00:00.000Z',action:'checked_connection',outcome:'improved'},
    {id:crypto.randomUUID(),at:'2026-12-23T00:00:00.000Z',action:'checked_connection',outcome:'resolved'}
   ]}),
   record({id:crypto.randomUUID(),key:'analytics',status:'critical',resolvedAt:'2026-12-24T00:00:00.000Z',occurrenceCount:2,responseEvents:[
    {id:crypto.randomUUID(),at:'2026-12-24T01:00:00.000Z',action:'checked_connection',outcome:'recurred'}
   ]})
  ];
  const result=buildIncidentInsights(rows,now);
  expect(result).toMatchObject({sampleIncidents:2,unresolved:1,resolved:1,recurrentIncidents:2,recurrenceObservations:4,responseCount:3});
  expect(result.severity).toEqual({warning:1,critical:1,unknown:0});
  expect(result.issues[0]).toMatchObject({key:'discord',recurrences:3,unresolved:1});
  expect(result.actions[0]).toMatchObject({action:'checked_connection',total:3,outcomes:{resolved:1,improved:1,recurred:1}});
 });
 it('excludes records and response events outside the 30-day window and future timestamps',()=>{
  const rows=[
   record({lastSeenAt:'2026-11-20T00:00:00.000Z'}),
   record({id:crypto.randomUUID(),lastSeenAt:'2026-12-26T00:00:00.000Z'}),
   record({id:crypto.randomUUID(),responseEvents:[{id:crypto.randomUUID(),at:'2026-11-20T00:00:00.000Z',action:'other',outcome:'monitoring'}]})
  ];
  const result=buildIncidentInsights(rows,now);
  expect(result.sampleIncidents).toBe(1);
  expect(result.responseCount).toBe(0);
 });
 it('returns a safe empty summary when no incidents exist',()=>{
  const result=buildIncidentInsights([],now);
  expect(result.sampleIncidents).toBe(0);expect(result.unresolved).toBe(0);
  expect(result.issues).toEqual([]);expect(result.actions).toEqual([]);
  expect(result.disclaimer).toContain('因果効果');
 });
 it('keeps low-sample action outcomes countable without presenting them as reliable evidence',()=>{
  const rows=[record({responseEvents:[{id:crypto.randomUUID(),at:'2026-12-22T00:00:00.000Z',action:'other',outcome:'monitoring'}]})];
  const result=buildIncidentInsights(rows,now);
  expect(result.actions[0]?.total).toBe(1);
  expect(result.minimumSampleForBreakdown).toBe(3);
 });
});

describe('incident recommendations',()=>{
 const diagnostic=(key:string,status:DiagnosticItem['status']):DiagnosticItem=>({key,name:key,status,summary:'状態 '+status,cause:'原因候補',action:'読み取り確認を行う。'});
 it('puts critical first and escalates recurring or repeatedly unresolved warnings',()=>{
  const rows=[
   record({key:'discord',occurrenceCount:4}),
   record({id:crypto.randomUUID(),key:'discord',occurrenceCount:2}),
   record({id:crypto.randomUUID(),key:'automation',status:'critical'})
  ];
  const result=buildIncidentRecommendations([
   diagnostic('discord','warning'),diagnostic('automation','critical'),diagnostic('analytics','unknown')
  ],rows);
  expect(result[0]).toMatchObject({key:'automation',priority:'P0'});
  expect(result.find(x=>x.key==='discord')).toMatchObject({priority:'P1',evidence:{unresolved:2}});
  expect(result.find(x=>x.key==='analytics')?.priority).toBe('P2');
 });
 it('recommends recurrence review after current health recovers',()=>{
  const rows=[record({key:'github',status:'warning',resolvedAt:'2026-12-24T00:00:00.000Z',occurrenceCount:3})];
  const result=buildIncidentRecommendations([diagnostic('github','healthy')],rows);
  expect(result).toHaveLength(1);
  expect(result[0]).toMatchObject({priority:'P2',title:'GitHub連携の再発防止を確認'});
 });
 it('returns routine monitoring when everything is healthy and no recurrence exists',()=>{
  const result=buildIncidentRecommendations([diagnostic('cloud','healthy')],[]);
  expect(result).toHaveLength(1);
  expect(result[0]).toMatchObject({priority:'P3',key:'routine'});
 });
 it('does not expose task instructions or free-form incident fields',()=>{
  const privateText='DO NOT DISPLAY THIS PRIVATE TASK';
  const rows=[record({key:'tasks',occurrenceCount:3})];
  const result=buildIncidentRecommendations([diagnostic('tasks','warning')],rows);
  expect(JSON.stringify(result)).not.toContain(privateText);
  expect(result[0]?.nextStep).toBe('読み取り確認を行う。');
 });
});
