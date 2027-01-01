"""Sync claim labels after changing an issue's assignees."""
import argparse
import json
import subprocess

REPO = "mu-2025/guji-island"


def changes(issue):
    if issue["state"] != "OPEN":
        return []
    labels = {label["name"] for label in issue["labels"]}
    edits = []
    if issue["assignees"]:
        if "可认领" in labels:
            edits.extend(["--remove-label", "可认领"])
        if not labels.intersection({"已认领", "待验收"}):
            edits.extend(["--add-label", "已认领"])
    elif "已认领" in labels:
        edits.extend(["--remove-label", "已认领"])
    return edits


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("issue", type=int)
    target = [str(parser.parse_args().issue), "-R", REPO]

    def read():
        return json.loads(subprocess.check_output(
            ["gh", "issue", "view", *target, "--json", "state,assignees,labels"]))

    edits = changes(read())
    if edits:
        subprocess.run(["gh", "issue", "edit", *target, *edits], check=True)
        if changes(read()):
            parser.error("负责人或标签已变化，请重新核对。")
