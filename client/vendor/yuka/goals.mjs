/**
 * Yuka 0.7.8 goal-driven agent design: Goal, CompositeGoal, GoalEvaluator, Think.
 * Excerpt of build/yuka.module.js (same folder, byte-for-byte npm release; see PROVENANCE.txt), lines 11653-12260,
 * with JSON (de)serialisation and the Logger call left out so Ground Conquest's commander doesn't load the whole 443 KB
 * library on phones. Behaviour of the kept methods is unchanged.
 *
 * The MIT License
 * Copyright © 2022 Yuka authors
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
 * rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
 * persons to whom the Software is furnished to do so, subject to the following conditions:
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
 * Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
 * WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
 * COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
 * OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
class Goal {
	constructor( owner = null ) { this.owner = owner; this.status = Goal.STATUS.INACTIVE; }
	activate() {}
	execute() {}
	terminate() {}
	handleMessage( /* telegram */ ) { return false; }
	active() { return this.status === Goal.STATUS.ACTIVE; }
	inactive() { return this.status === Goal.STATUS.INACTIVE; }
	completed() { return this.status === Goal.STATUS.COMPLETED; }
	failed() { return this.status === Goal.STATUS.FAILED; }
	replanIfFailed() { if ( this.failed() === true ) { this.status = Goal.STATUS.INACTIVE; } return this; }
	activateIfInactive() { if ( this.inactive() === true ) { this.status = Goal.STATUS.ACTIVE; this.activate(); } return this; }
}
Goal.STATUS = Object.freeze( { ACTIVE: 'active', INACTIVE: 'inactive', COMPLETED: 'completed', FAILED: 'failed' } );

class CompositeGoal extends Goal {
	constructor( owner = null ) { super( owner ); this.subgoals = new Array(); }
	addSubgoal( goal ) { this.subgoals.unshift( goal ); return this; }
	removeSubgoal( goal ) { const index = this.subgoals.indexOf( goal ); this.subgoals.splice( index, 1 ); return this; }
	clearSubgoals() { const subgoals = this.subgoals; for ( let i = 0, l = subgoals.length; i < l; i ++ ) { subgoals[ i ].terminate(); } subgoals.length = 0; return this; }
	currentSubgoal() { const length = this.subgoals.length; return length > 0 ? this.subgoals[ length - 1 ] : null; }
	executeSubgoals() {
		const subgoals = this.subgoals;
		for ( let i = subgoals.length - 1; i >= 0; i -- ) {
			const subgoal = subgoals[ i ];
			if ( ( subgoal.completed() === true ) || ( subgoal.failed() === true ) ) {
				if ( subgoal instanceof CompositeGoal ) { subgoal.clearSubgoals(); }
				subgoal.terminate(); subgoals.pop();
			} else { break; }
		}
		const subgoal = this.currentSubgoal();
		if ( subgoal !== null ) {
			subgoal.activateIfInactive(); subgoal.execute();
			if ( ( subgoal.completed() === true ) && ( subgoals.length > 1 ) ) { return Goal.STATUS.ACTIVE; } else { return subgoal.status; }
		} else { return Goal.STATUS.COMPLETED; }
	}
	hasSubgoals() { return this.subgoals.length > 0; }
	handleMessage( telegram ) { const subgoal = this.currentSubgoal(); if ( subgoal !== null ) { return subgoal.handleMessage( telegram ); } return false; }
}

class GoalEvaluator {
	constructor( characterBias = 1 ) { this.characterBias = characterBias; }
	calculateDesirability( /* owner */ ) { return 0; }
	setGoal( /* owner */ ) {}
}

class Think extends CompositeGoal {
	constructor( owner = null ) { super( owner ); this.evaluators = new Array(); }
	activate() { this.arbitrate(); }
	execute() {
		this.activateIfInactive();
		const subgoalStatus = this.executeSubgoals();
		if ( subgoalStatus === Goal.STATUS.COMPLETED || subgoalStatus === Goal.STATUS.FAILED ) { this.status = Goal.STATUS.INACTIVE; }
	}
	terminate() { this.clearSubgoals(); }
	addEvaluator( evaluator ) { this.evaluators.push( evaluator ); return this; }
	removeEvaluator( evaluator ) { const index = this.evaluators.indexOf( evaluator ); this.evaluators.splice( index, 1 ); return this; }
	arbitrate() {
		const evaluators = this.evaluators;
		let bestDesirability = - 1; let bestEvaluator = null;
		for ( let i = 0, l = evaluators.length; i < l; i ++ ) {
			const evaluator = evaluators[ i ];
			let desirability = evaluator.calculateDesirability( this.owner );
			desirability *= evaluator.characterBias;
			if ( desirability >= bestDesirability ) { bestDesirability = desirability; bestEvaluator = evaluator; }
		}
		if ( bestEvaluator !== null ) { bestEvaluator.setGoal( this.owner ); }
		return this;
	}
}

export { Goal, CompositeGoal, GoalEvaluator, Think };
