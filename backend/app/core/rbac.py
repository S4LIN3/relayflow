from enum import Enum


class WorkspaceRole(str, Enum):
    OWNER = "owner"
    ADMIN = "admin"
    EDITOR = "editor"
    VIEWER = "viewer"


ROLE_RANK: dict[WorkspaceRole, int] = {
    WorkspaceRole.VIEWER: 1,
    WorkspaceRole.EDITOR: 2,
    WorkspaceRole.ADMIN: 3,
    WorkspaceRole.OWNER: 4,
}


def has_role(member_role: str | WorkspaceRole, required_role: WorkspaceRole) -> bool:
    try:
        actual = WorkspaceRole(member_role)
    except ValueError:
        return False
    return ROLE_RANK[actual] >= ROLE_RANK[required_role]
