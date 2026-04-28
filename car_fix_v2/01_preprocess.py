import pandas as pd
import os

file_path="car_fix_small"

# Function to read all files in a directory and store their names in a list
def get_all_files_in_directory(directory_path):
    try:
        # List all files in the directory
        files = [file for file in os.listdir(directory_path) if os.path.isfile(os.path.join(directory_path, file))]
        return files
    except FileNotFoundError:
        print(f"The directory {directory_path} does not exist.")
        return []
    except Exception as e:
        print(f"An error occurred: {e}")
        return []


# Example usage
directory_path = "car_fix_small"  # Replace with your directory path
file_list = get_all_files_in_directory(directory_path)
print("Files in directory:", len(file_list))

start_frame_id= int(file_list[0].split("_")[1]) # name stored as frame_<frame_id>_sec_mil_sec.jpeg
t_data = len(file_list)
# Create a DataFrame with specified columns and populate it
def create_dataframe(t_data):
    data = {
        "frame_id": list(range(0+start_frame_id, t_data+start_frame_id)),
        "timestamp":[None] * t_data,
        "image": [None] * t_data,
        # "segment_id":[None] * t_data,
        # "action_start":[None] * t_data,
        # "action_end":[None] * t_data,
        # "action":[None] * t_data,
        # "label": [None] * t_data,
        # "object":[None] * t_data,
        "annotator": ["SMA"] * t_data,
        "time_sec":[None] * t_data
    }
    df = pd.DataFrame(data)
    return df

# Example usage
df_combine = create_dataframe(t_data)
print(df_combine)

for frame in range(0,len(file_list)):
        _,frame_num,time_sec,time_ms=file_list[frame][:-4].split("_")
        time_sec=float(time_sec)+int(time_ms)/1000
        min,sec=int(time_sec//60),int(time_sec)%60
        img=file_list[frame]
        # print(row["image"][:-4].split("_"))
        df_combine.loc[df_combine["frame_id"] == int(frame_num), ["timestamp", "image", "time_sec"]] = [f"{min}:{sec:02}", img,  time_sec #f"frame_{str(frame_num).zfill(6)}_{time_sec}_{time_ms}.jpg"
                                                                                                    
]

df_1=pd.read_csv("segmentation_original_new.csv")

# sanity check
# df_combine["timestamp"][:5]

# Convert timestamp from min:sec to total seconds for easier comparison
def convert_to_seconds(timestamp):
    # print(f"timestamp: {timestamp}")
    minutes, seconds = map(float, timestamp.split(":"))
    return minutes * 60 + seconds
df1= df_1.copy()
# print(df2.columns.tolist())
df1['start_time'] = df1['Start time'].apply(convert_to_seconds)
df1['end_time'] = df1['End time'].apply(convert_to_seconds)
# df2['start_time'] = df2['task start'].apply(convert_to_seconds)


# Iterate through df2 and update df1
for i in range(len(df1)):
    action_id = df1.loc[i, 'action_id']
    action = df1.loc[i, 'Segment'] # changed
    segment_id= df1.loc[i, 'segment_id']
    object= df1.loc[i, 'Objects']
    # title = df2.loc[i, 'title'] # changed
    # outcome= df2.loc[i, 'outcome'] # changed
    start_time = df1.loc[i, 'start_time']
    end_time = df1.loc[i , 'end_time'] if i  < len(df1) else float('inf')

    # print(f"action: {action}")
    # Update df1 where start_time <= df1[timestamp_seconds] < end_time
    df_combine.loc[(df_combine['time_sec'] >= start_time) & (df_combine['time_sec'] < end_time), ['action_id', 'action','segment_id', 'object' ]] = action_id, action,segment_id, object



# sanity check
print(df_combine[["object","action_id", "action"]].head(5))



# get the label


annotation_csv=pd.read_csv("main_annotation_complete.csv")
list_csv= [annotation_csv]

for df in list_csv:
    # iterate over all the data points for image, label and save it in the df_combine image and label
    for index,row in df.iterrows():
        _,_,frame_num,time_sec,time_ms=row["image"][:-4].split("_")
        # print(f"frame_num: {frame_num}")
        min,sec=int(int(time_sec)//60),int(int(time_sec)%60)
        # print(row["image"][:-4].split("_"))
        df_combine.loc[df_combine["frame_id"] == int(frame_num), ["label"]] = [row["label"]
                                                                                                    
]




# sanity check
print(df_combine[["label","object","action_id", "action"]].head(5))





df_combine.to_csv("01_car_fix_v2_complete.csv", index=False)




