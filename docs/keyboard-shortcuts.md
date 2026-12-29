# Keyboard shortcuts

Conch is built for the keyboard. Press `Cmd + K` (`Ctrl + K` on Windows and Linux) on any row to see what else it can do.

## Launcher

| macOS                    | Windows and Linux     | Action                                             |
| ------------------------ | --------------------- | -------------------------------------------------- |
| `Option + Shift + Space` | `Alt + Shift + Space` | Open or close the launcher (change it in Settings) |
| `Up` / `Down`            | `Up` / `Down`         | Move through the list                              |
| `Enter`                  | `Enter`               | Ask, run the widget, or open the board             |
| `Tab`                    | `Tab`                 | Edit a widget's inputs before it runs              |
| `Cmd + K`                | `Ctrl + K`            | Actions for the selected row                       |
| `Cmd + E`                | `Ctrl + E`            | Open the SQL editor, with the SQL typed after `>`  |
| `Cmd + Y`                | `Ctrl + Y`            | Search past questions and SQL                      |
| `>` / `#` / `@`          | `>` / `#` / `@`       | Run SQL, browse tables, switch connection          |
| `Cmd + ,`                | `Ctrl + ,`            | Settings                                           |
| `Esc`                    | `Esc`                 | Go back, clear the field, then close               |

## History, themes and actions

| macOS               | Windows and Linux  | Action                                |
| ------------------- | ------------------ | ------------------------------------- |
| `Control + X`       | `Ctrl + Shift + X` | Remove or delete the selected row     |
| `Cmd + P`           | `Ctrl + P`         | Choose which connection History shows |
| `Control + N` / `P` | Arrow keys only    | Move through the launcher and History |

## Answers

| macOS             | Windows and Linux  | Action                            |
| ----------------- | ------------------ | --------------------------------- |
| `Enter`           | `Enter`            | Refine the answer in place        |
| `Cmd + Enter`     | `Ctrl + Enter`     | Ask a new question                |
| `Cmd + number`    | `Ctrl + number`    | Switch between the answer's views |
| `Cmd + E`         | `Ctrl + E`         | Show or hide the SQL              |
| `Cmd + Shift + E` | `Ctrl + Shift + E` | Open the SQL in the SQL editor    |
| `Cmd + C`         | `Ctrl + C`         | Copy the SQL                      |
| `Cmd + S`         | `Ctrl + S`         | Save as a widget                  |
| `Cmd + Shift + S` | `Ctrl + Shift + S` | Save as a widget with inputs      |
| `Esc`             | `Esc`              | Stop a running answer             |

## SQL editor

Press `Cmd + E` (`Ctrl + E`) in the launcher.

| macOS                 | Windows and Linux      | Action                                              |
| --------------------- | ---------------------- | --------------------------------------------------- |
| `Cmd + Enter`         | `Ctrl + Enter`         | Run the statement at the cursor, or the selection   |
| `Cmd + Shift + Enter` | `Ctrl + Shift + Enter` | Run every statement                                 |
| `Cmd + .`             | `Ctrl + .`             | Stop                                                |
| `Cmd + 1` to `9`      | `Ctrl + 1` to `9`      | Show the result of that statement                   |
| `Cmd + S`             | `Ctrl + S`             | Review and commit the open transaction              |
| `Cmd + Shift + F`     | `Ctrl + Shift + F`     | Format the SQL                                      |
| `Tab` / `Enter`       | `Tab` / `Enter`        | Take the suggestion                                 |
| `Esc`                 | `Esc`                  | Stop, or go back (twice when a transaction is open) |

## Table rows

Press `#`, choose a table, and press `Enter`.

| macOS                 | Windows and Linux       | Action                                     |
| --------------------- | ----------------------- | ------------------------------------------ |
| Arrow keys            | Arrow keys              | Move between cells                         |
| `Enter`, or just type | `Enter`, or just type   | Edit the cell                              |
| `Tab` / `Shift + Tab` | `Tab` / `Shift + Tab`   | Keep the cell and move to the next or last |
| `Backspace`           | `Backspace`             | Set the cell to `NULL`                     |
| `Cmd + N`             | `Ctrl + N`              | Add a row                                  |
| `Cmd + Backspace`     | `Ctrl + Shift + X`      | Delete the row, or keep it after all       |
| `Cmd + Z`             | `Ctrl + Z`              | Undo                                       |
| `Cmd + S`             | `Ctrl + S`              | Review every change and save               |
| `Cmd + F`             | `Ctrl + F`              | Filter the rows                            |
| `Cmd + ]` / `Cmd + [` | `Ctrl + ]` / `Ctrl + [` | Next or previous page                      |
| `Cmd + R`             | `Ctrl + R`              | Reload                                     |
| `Cmd + C`             | `Ctrl + C`              | Copy the cell                              |
| `Cmd + Shift + C`     | `Ctrl + Shift + C`      | Copy the row as JSON                       |
| `Esc`                 | `Esc`                   | Go back (twice when changes are unsaved)   |

## Boards

| macOS                     | Windows and Linux      | Action                                              |
| ------------------------- | ---------------------- | --------------------------------------------------- |
| `Cmd + R`                 | `Ctrl + R`             | Refresh every tile                                  |
| `Cmd + E`                 | `Ctrl + E`             | Enter or leave edit mode                            |
| `Option + Left` / `Right` | `Alt + Left` / `Right` | Move the focused tile (edit mode)                   |
| `Option + Up` / `Down`    | `Alt + Up` / `Down`    | Make the focused tile larger or smaller (edit mode) |
| `Esc`                     | `Esc`                  | Leave edit mode                                     |

## Apps (experimental)

| macOS             | Windows and Linux  | Action                                                 |
| ----------------- | ------------------ | ------------------------------------------------------ |
| `Cmd + S`         | `Ctrl + S`         | Review and save the app you just built (launcher)      |
| `Cmd + R`         | `Ctrl + R`         | Run every source again                                 |
| `Cmd + E`         | `Ctrl + E`         | Enter or leave edit mode (cards move like board tiles) |
| `Cmd + Shift + E` | `Ctrl + Shift + E` | Change the app with a prompt                           |
| `Esc`             | `Esc`              | Discard a change in progress, or leave edit mode       |

## How Windows and Linux differ

`Ctrl` does what `Cmd` does on macOS, `Alt` stands in for `Option`, and `Win` (`Super` on Linux) works only in the launcher hotkey. Three things are not a straight swap:

- **Removing** is always `Ctrl + Shift + X`. `Ctrl + X` cuts text and `Ctrl + Backspace` deletes a word, so Conch leaves both to the field you are typing in.
- **`Ctrl + N` and `Ctrl + P`** add a row or a theme and choose a connection. They don't move the selection as `Control + N` and `Control + P` do on macOS.
- **`AltGr`** types characters. Conch never reads it as `Ctrl + Alt`, so `@` or `[` on your layout doesn't run a shortcut.
