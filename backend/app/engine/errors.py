class EngineError(Exception):
    """Base error for workflow graph or execution failures."""


class GraphValidationError(EngineError):
    """Raised when a workflow definition graph is invalid."""


class NodeExecutionError(EngineError):
    """Raised when a node fails during execution."""


class ExpressionError(EngineError):
    """Raised when an expression is invalid or unsafe."""


class WorkflowCancelledError(EngineError):
    """Raised when an execution is cancelled."""
