# gym_management_system.py

import tkinter as tk
from tkinter import ttk, font
from tkinter import messagebox
from member import Member
from styles import setup_styles
from constants import MEMBERSHIP_PLANS
import pandas as pd
import json

class GymManagementSystem:
    def __init__(self, master):
        self.master = master
        self.master.title("Gym Management System")
        self.master.geometry("1200x600")  # Increased window size
        
        self.customFont = font.Font(family="Calibri", size=12)  # Calibri font

        self.style = ttk.Style()
        self.style.configure("Treeview", font=self.customFont)
        self.style.configure("TLabel", font=self.customFont)
        self.style.configure("TButton", font=self.customFont)
        self.style.configure("TEntry", font=self.customFont)
        
        self.id_var = tk.StringVar()
        self.id_var.trace_add("write", self.validate_id)
        self.membership_plan_var = tk.StringVar()
        self.note_var = tk.StringVar()
        self.phone_number_var = tk.StringVar()
        self.phone_number_var.trace_add("write", self.validate_phone_number)
        
        self.create_widgets()  # Widgets are created

        self.read_members_from_excel()  # Read from Excel instead of JSON

        self.load_members()  # Populate the tree view with the loaded members
        
        # Set up validation command for the phone number after creating the phone_number_entry
        vcmd_phone = (self.master.register(self.validate_phone_number), '%d', '%i', '%P', '%s', '%S', '%v', '%V', '%W')
        self.phone_number_entry = ttk.Entry(self.add_member_frame, textvariable=self.phone_number_var, validate='key', validatecommand=vcmd_phone)
        self.phone_number_entry.grid(column=1, row=2, padx=5, pady=5, sticky=tk.W)

        # self.load_members_from_file()  # Load members from file
        self.load_members()  # Populate the tree view with the loaded members

        
    import pandas as pd

    def read_members_from_excel(self):
        # Load the Excel file
        df = pd.read_excel('members.xlsx')  # Make sure to use the correct file name
        
        # Iterate over the DataFrame rows
        for index, row in df.iterrows():
            # Insert each member into the Treeview
            # The columns should be in the same order as the Treeview columns
            self.tree.insert('', 'end', values=(
                row['ID'], 
                row['Name'], 
                row['Phone Number'],
                row['Membership Plan'],
                row['Notes']
            ))

    
    def save_members_to_excel(self):
        # Collect all member data from the Treeview or an internal data structure
        members_data = []  # This should be populated with the actual data

        # Create a DataFrame from the collected data
        df = pd.DataFrame(members_data, columns=['ID', 'Name', 'Phone Number', 'Membership Plan', 'Notes'])
        
        # Write the DataFrame to an Excel file
        df.to_excel('members.xlsx', index=False)

        
    # Assuming `tree` is your TreeView widget and `self.members` is your data
    def insert_member_to_treeview(self, member):
        self.tree.insert('', 'end', values=(
            member['member_id'], 
            member['name'], 
            member['phone_number'], 
            member['membership_plan'], 
            member['notes']
        ))


    def create_widgets(self):
        # This is where you initialize your Treeview
        self.tree = ttk.Treeview(self.master)
        
        self.tabControl = ttk.Notebook(self.master)
        self.tab1 = ttk.Frame(self.tabControl)
        self.tab2 = ttk.Frame(self.tabControl)
        self.tabControl.add(self.tab1, text='Members')
        self.tabControl.add(self.tab2, text='Attendance')
        self.tabControl.pack(expand=1, fill="both", padx=10, pady=10)

        # Members Tab
        # self.tree = ttk.Treeview(self.tab1, columns=('ID', 'Name', 'Phone Number', 'Membership Plan', 'Notes'), show='headings')
        
        # Set up the columns, headings, etc. for the tree
        self.tree['columns'] = ('ID', 'Name', 'Phone Number', 'Membership Plan', 'Notes')
        
        self.tree.heading('ID', text='ID')
        self.tree.heading('Name', text='Name')
        self.tree.heading('Phone Number', text='Phone Numbers')
        self.tree.heading('Membership Plan', text='Membership Plan')
        self.tree.heading('Notes', text='Notes')
        # self.tree.pack(side=tk.TOP, fill=tk.BOTH, expand=True, padx=10, pady=(0, 10))
        self.tree.bind('<<TreeviewSelect>>', self.on_tree_select)

        # Pack the tree or place it on the grid
        self.tree.pack(side=tk.TOP, fill=tk.BOTH, expand=True, padx=10, pady=(0, 10))
        self.tree.pack(fill='both', expand=True)

        self.add_member_frame = ttk.LabelFrame(self.tab1, text='Add / Update Member')
        self.add_member_frame.pack(fill="both", expand=True, padx=10, pady=10)
        self.add_member_frame.columnconfigure(0, weight=1)
        self.add_member_frame.columnconfigure(1, weight=2)
        self.add_member_frame.columnconfigure(2, weight=1)

        ttk.Label(self.add_member_frame, text='ID:').grid(column=0, row=0, sticky=tk.W, padx=10, pady=10)
        ttk.Label(self.add_member_frame, text='Name:').grid(column=0, row=1, sticky=tk.W, padx=10, pady=10)
        ttk.Label(self.add_member_frame, text='Phone Number:').grid(column=0, row=2, sticky=tk.W, padx=10, pady=10)
        ttk.Label(self.add_member_frame, text='Membership Plan:').grid(column=0, row=3, sticky=tk.W, padx=10, pady=10)
        
        ttk.Label(self.add_member_frame, text='Notes:').grid(column=5, row=0, sticky=tk.NW, padx=5, pady=5)
        self.notes_text = tk.Text(self.add_member_frame, wrap='word', height=5, font=self.customFont)
        self.notes_text.grid(column=5, row=1, sticky=tk.EW, padx=5, pady=5)
        self.add_member_frame.columnconfigure(1, weight=1)  # Make the text field expandable

        self.id_var = tk.StringVar()
        self.name_var = tk.StringVar()
        self.phone_number_var = tk.StringVar()
        self.membership_plan_var = tk.StringVar()

        vcmd_phone = (self.master.register(self.validate_phone_number), '%d', '%i', '%P', '%s', '%S', '%v', '%V', '%W')
        self.phone_number_entry = ttk.Entry(self.add_member_frame, textvariable=self.phone_number_var, validate='key', validatecommand=vcmd_phone)

        vcmd = (self.master.register(self.validate_id), '%S')
        
        self.phone_number_entry.grid(column=1, row=2, padx=5, pady=5, sticky=tk.W)
        
        ttk.Entry(self.add_member_frame, textvariable=self.id_var, validate='key', validatecommand=vcmd).grid(column=1, row=0, padx=5, pady=5, sticky=tk.W)
        ttk.Entry(self.add_member_frame, textvariable=self.name_var).grid(column=1, row=1, padx=5, pady=5, sticky=tk.W)
        ttk.Entry(self.add_member_frame, textvariable=self.phone_number_var).grid(column=1, row=2, padx=5, pady=5, sticky=tk.W)
        ttk.Entry(self.add_member_frame, textvariable=self.membership_plan_var).grid(column=1, row=3, padx=5, pady=5, sticky=tk.W)

        ttk.Button(self.add_member_frame, text='Add Member', command=self.add_member).grid(column=0, row=4, padx=10, pady=10, sticky=tk.W)
        ttk.Button(self.add_member_frame, text='Update Member', command=self.update_member).grid(column=1, row=4, padx=10, pady=10, sticky=tk.W)
        ttk.Button(self.add_member_frame, text='Delete Member', command=self.delete_member).grid(column=2, row=4, padx=10, pady=10, sticky=tk.W)
        
        
        membership_plans = [
            "1 - Year Subscription",
            "6 - Month Subscription",
            "3 - Month Subscription",
            "2 - Month Subscription",
            "1 - Month Subscription",
            "15 days Subscription",
            "7 Days Subscription",
            "1 day Subscription"
        ]
        membership_plan_combobox = ttk.Combobox(self.add_member_frame, textvariable=self.membership_plan_var, values=membership_plans, state='readonly')
        membership_plan_combobox.grid(column=1, row=3, padx=5, pady=5, sticky=tk.W)
        
        self.load_members()
    
    def on_tree_select(self, event=None):  # event is not used but must be accepted
        # print("Selection event triggered")
        selected_items = self.tree.selection()
        # print(f"Selected items: {selected_items}")
        if selected_items:
            selected_item = selected_items[0]
            selected_member = self.tree.item(selected_item)['values']
            self.id_var.set(selected_member[0])
            self.name_var.set(selected_member[1])
            self.phone_number_var.set(selected_member[2])
            self.membership_plan_var.set(selected_member[3])
            self.notes_text.delete('1.0', tk.END)
            self.notes_text.insert(tk.END, selected_member[4])
        else:
            self.clear_form()
            
                                        ############# Validation ###################
    
    def validate_id(self, S):
        if S.isdigit() or S == "":
            return True
        else:
            self.master.bell()
            return False
    
    def validate_phone_number(self, action, index, value_if_allowed, prior_value, text, validation_type, trigger_type, widget_name):
        # if the action is 1, it means that user is trying to add characters.
        if action == '1':
            # First check if all characters are digits.
            if not text.isdigit():
                return False
            
            # Check the total length of the phone number after adding the new digit.
            if len(value_if_allowed) > 11:
                return False
            
            # If the first digit is being added, it must be 0.
            if index == '0' and text != '0':
                return False
            
            # If the second digit is being added, it must be 1.
            if index == '1' and text != '1':
                return False
            
        return True

                                        ############# Members Control ###################
   
    def add_member(self):
        member_id = self.id_var.get().strip()
        name = self.name_var.get().strip()
        phone_number = self.phone_number_var.get().strip()
        membership_plan = self.membership_plan_var.get().strip()
        notes = self.notes_text.get('1.0', 'end-1c').strip()

        # Check if any field is empty
        if not member_id or not name or not phone_number or not membership_plan:
            messagebox.showerror("Error", "All fields must be filled out.")
            return

        if member_id in self.members:
            messagebox.showerror("Error", "Member with this ID already exists.")
        else:
            # When creating a new member, make sure to convert the phone number to a string
            member = Member(member_id, name, str(phone_number), membership_plan, notes)
            self.members[member_id] = member
            self.save_members_to_file()
            self.load_members()
            messagebox.showinfo("Success", "Member added successfully.")

    def update_member(self):
        member_id = self.id_var.get()
        if member_id not in self.members:
            messagebox.showerror("Error", "Member not found.")
        else:
            self.members[member_id].name = self.name_var.get()
            self.members[member_id].phone_number = self.phone_number_var.get()
            self.members[member_id].membership_plan = self.membership_plan_var.get()
            self.load_members()
            messagebox.showinfo("Success", "Member updated successfully.")
        self.save_members_to_file()

    def delete_member(self):
        selected_items = self.tree.selection()
        if selected_items:  # Check if there is an item selected
            selected_item = selected_items[0]
            selected_member_id = self.tree.item(selected_item)['values'][0]
            
            # Convert to string if the IDs are stored as strings in the dictionary
            selected_member_id = str(selected_member_id)

            # Ask for confirmation
            response = messagebox.askyesno("Confirm Delete", "Are you sure you want to delete this member?")
            if response:
                # Proceed with deletion if the user confirmed
                try:
                    # Attempt to delete the member from the dictionary
                    del self.members[selected_member_id]
                    # Delete the member from the treeview
                    self.tree.delete(selected_item)
                    # Save the updated members list to the file
                    self.save_members_to_file()
                    # Clear the form if needed
                    self.clear_form()
                except KeyError as e:
                    messagebox.showerror("Error", f"Could not delete member with ID {selected_member_id}: {e}")
        else:
            messagebox.showerror("Selection Error", "No member selected to delete.")
            
    def load_members(self):
        for i in self.tree.get_children():
            self.tree.delete(i)
        for member_id, member in self.members.items():
            # Insert the phone number as a string, ensuring leading zero is kept
            self.tree.insert('', 'end', values=member.to_list())


                                                    ############# Clearence ###################

    def clear_form(self):
        # Clear all fields
        self.id_var.set('')
        self.name_var.set('')
        self.phone_number_var.set('')
        self.membership_plan_var.set('')
        self.notes_text.delete('1.0', tk.END)
