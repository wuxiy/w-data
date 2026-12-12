import test from 'node:test';
import assert from 'node:assert/strict';
import { checkRuleCoverage } from './build.mjs';

test('表与 UI 规则同时拒绝缺项、重复与孤儿，不以数量相等代替集合相等', () => {
  for (const label of ['表规则', 'UI 规则']) {
    let problems = [];
    checkRuleCoverage(problems, ['a', 'b'], ['a', 'b'], label);
    assert.deepEqual(problems, []);
    problems = [];
    checkRuleCoverage(problems, ['a', 'b'], ['a', 'a'], label);
    assert.match(problems.join('\n'), /重复/);
    assert.match(problems.join('\n'), /缺少/);
    problems = [];
    checkRuleCoverage(problems, ['a', 'b'], ['a', 'c'], label);
    assert.match(problems.join('\n'), /多出/);
    assert.match(problems.join('\n'), /缺少/);
  }
});
