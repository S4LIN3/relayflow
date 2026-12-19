"""Safe AST-based expression evaluator for {{ ... }} templates.

Supports:
- Property & index lookups: {{ $json.customer.email }}, {{ $json.items[0].name }}
- Previous node references: {{ $node["Webhook Trigger"].json.email }}
- Workspace variables: {{ $vars.API_BASE }}
- Execution metadata: {{ $execution.id }}, {{ $execution.trigger_type }}
- Safe comparisons, boolean logic, arithmetic, and ternary conditionals
- Safe helper functions: len, str, int, float, bool, upper, lower, strip, round, min, max, sum, abs, now

Never calls eval() / exec(), denies dunder attributes, imports, and arbitrary callables.
"""
from __future__ import annotations

import ast
import operator
import re
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from app.engine.errors import ExpressionError

_EXPR_PATTERN = re.compile(r"\{\{(.+?)\}\}", re.DOTALL)
_DOLLAR_IDENT = re.compile(r"\$([A-Za-z_][A-Za-z0-9_]*)")

_BINARY_OPS: dict[type[ast.operator], Callable[[Any, Any], Any]] = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
}

_UNARY_OPS: dict[type[ast.unaryop], Callable[[Any], Any]] = {
    ast.Not: operator.not_,
    ast.USub: operator.neg,
    ast.UAdd: operator.pos,
}

_CMP_OPS: dict[type[ast.cmpop], Callable[[Any, Any], bool]] = {
    ast.Eq: operator.eq,
    ast.NotEq: operator.ne,
    ast.Lt: operator.lt,
    ast.LtE: operator.le,
    ast.Gt: operator.gt,
    ast.GtE: operator.ge,
    ast.In: lambda a, b: a in b,
    ast.NotIn: lambda a, b: a not in b,
}

_SAFE_FUNCS: dict[str, Callable[..., Any]] = {
    "len": len,
    "str": str,
    "int": int,
    "float": float,
    "bool": bool,
    "abs": abs,
    "min": min,
    "max": max,
    "sum": sum,
    "round": round,
    "upper": lambda s: str(s).upper(),
    "lower": lambda s: str(s).lower(),
    "strip": lambda s: str(s).strip(),
    "now": lambda: datetime.now(UTC).isoformat(),
}


def _safe_getattr(obj: Any, attr: str) -> Any:
    if attr.startswith("_"):
        raise ExpressionError(f"Access to private attribute '{attr}' is forbidden.")
    if isinstance(obj, dict):
        return obj.get(attr)
    if isinstance(obj, _AttrDict):
        return obj.get(attr)
    raise ExpressionError(f"Attribute access '{attr}' is not allowed on type {type(obj).__name__}.")


class _AttrDict(dict):
    """Internal wrapper for top-level expression namespaces."""


def _preprocess(expr: str) -> str:
    # Convert $json -> __rf_json safely outside string literals (simple token replace)
    return _DOLLAR_IDENT.sub(r"__rf_\1", expr.strip())


def _eval_node(node: ast.AST, env: dict[str, Any]) -> Any:
    if isinstance(node, ast.Expression):
        return _eval_node(node.body, env)
    if isinstance(node, ast.Constant):
        return node.value
    if isinstance(node, ast.Name):
        if node.id in env:
            return env[node.id]
        if node.id == "true":
            return True
        if node.id == "false":
            return False
        if node.id == "null":
            return None
        raise ExpressionError(f"Unknown identifier '{node.id}'.")
    if isinstance(node, ast.Attribute):
        base = _eval_node(node.value, env)
        return _safe_getattr(base, node.attr)
    if isinstance(node, ast.Subscript):
        base = _eval_node(node.value, env)
        key = _eval_node(node.slice, env)
        if isinstance(base, (dict, list, tuple, str)):
            try:
                return base[key]
            except (KeyError, IndexError, TypeError):
                return None
        return None
    if isinstance(node, ast.BinOp):
        op_fn = _BINARY_OPS.get(type(node.op))
        if not op_fn:
            raise ExpressionError(f"Unsupported binary operator {type(node.op).__name__}.")
        return op_fn(_eval_node(node.left, env), _eval_node(node.right, env))
    if isinstance(node, ast.UnaryOp):
        op_fn = _UNARY_OPS.get(type(node.op))
        if not op_fn:
            raise ExpressionError(f"Unsupported unary operator {type(node.op).__name__}.")
        return op_fn(_eval_node(node.operand, env))
    if isinstance(node, ast.BoolOp):
        values = [_eval_node(v, env) for v in node.values]
        if isinstance(node.op, ast.And):
            return all(values)
        if isinstance(node.op, ast.Or):
            return any(values)
        raise ExpressionError("Unsupported boolean operator.")
    if isinstance(node, ast.Compare):
        left = _eval_node(node.left, env)
        for op, comparator in zip(node.ops, node.comparators, strict=True):
            op_fn = _CMP_OPS.get(type(op))
            if not op_fn:
                raise ExpressionError(f"Unsupported comparison {type(op).__name__}.")
            right = _eval_node(comparator, env)
            if not op_fn(left, right):
                return False
            left = right
        return True
    if isinstance(node, ast.IfExp):
        return _eval_node(node.body, env) if _eval_node(node.test, env) else _eval_node(node.orelse, env)
    if isinstance(node, ast.List):
        return [_eval_node(el, env) for el in node.elts]
    if isinstance(node, ast.Tuple):
        return tuple(_eval_node(el, env) for el in node.elts)
    if isinstance(node, ast.Dict):
        return {
            _eval_node(k, env): _eval_node(v, env)
            for k, v in zip(node.keys, node.values, strict=True)
            if k is not None
        }
    if isinstance(node, ast.Call):
        if not isinstance(node.func, ast.Name):
            raise ExpressionError("Only safe built-in function calls are allowed.")
        fn = _SAFE_FUNCS.get(node.func.id)
        if not fn:
            raise ExpressionError(f"Function '{node.func.id}' is not allowed in expressions.")
        if node.keywords:
            raise ExpressionError("Keyword arguments are not supported in expressions.")
        args = [_eval_node(a, env) for a in node.args]
        return fn(*args)

    raise ExpressionError(f"Unsupported expression syntax: {type(node).__name__}.")


def build_expression_env(
    *,
    item: dict[str, Any] | None = None,
    node_outputs: dict[str, list[dict[str, Any]]] | None = None,
    variables: dict[str, Any] | None = None,
    execution_meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    wrapped_nodes = {
        name: {"json": (items[0] if items else {}), "items": items}
        for name, items in (node_outputs or {}).items()
    }
    return {
        "__rf_json": item or {},
        "__rf_node": wrapped_nodes,
        "__rf_vars": variables or {},
        "__rf_execution": execution_meta or {},
    }


def evaluate_expression(expr: str, env: dict[str, Any]) -> Any:
    source = _preprocess(expr)
    try:
        tree = ast.parse(source, mode="eval")
    except SyntaxError as exc:
        raise ExpressionError(f"Invalid expression '{expr}': {exc.msg}") from exc
    return _eval_node(tree, env)


def resolve_value(value: Any, env: dict[str, Any]) -> Any:
    """Recursively resolve {{ ... }} expressions inside strings, dicts, and lists."""
    if isinstance(value, str):
        matches = list(_EXPR_PATTERN.finditer(value))
        if not matches:
            return value
        # Pure expression returns the typed value (number, dict, bool, list, etc.)
        if len(matches) == 1 and matches[0].group(0) == value.strip():
            return evaluate_expression(matches[0].group(1), env)
        # Mixed string interpolation
        def _repl(match: re.Match[str]) -> str:
            val = evaluate_expression(match.group(1), env)
            return "" if val is None else str(val)

        return _EXPR_PATTERN.sub(_repl, value)
    if isinstance(value, dict):
        return {k: resolve_value(v, env) for k, v in value.items()}
    if isinstance(value, list):
        return [resolve_value(v, env) for v in value]
    return value
