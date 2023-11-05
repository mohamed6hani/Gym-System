# main.py

import tkinter as tk
from gym_management_system import GymManagementSystem

def main():
    root = tk.Tk()
    root.resizable(False, False)
    app = GymManagementSystem(master=root)
    root.mainloop()

if __name__ == "__main__":
    main()
